import type { GritleafDB, WaterLog } from "./db.ts";
import { createRepo, type RepoOptions } from "./repo.ts";

/**
 * Water (#102). Every drink is its own row, so drinks logged on two devices add up
 * instead of one replacing the other.
 */

/** One glass, until they drink another amount. */
export const GLASS_ML = 250;
export const MAX_DRINK_ML = 3000;
export const MIN_GOAL_ML = 500;
export const MAX_GOAL_ML = 10_000;

export interface WaterDay {
  /** The day's drinks, first one first. */
  drinks: WaterLog[];
  total: number;
  goal: number | undefined;
  /** What one tap adds: as much as the last drink, on any day. */
  glass: number;
}

export const ml = (n: number) => `${n.toLocaleString("en-GB")} ml`;

/** What's wrong with an amount in whole ml, or undefined. */
export function waterProblem(
  what: string,
  value: number,
  min: number,
  max: number,
): string | undefined {
  return Number.isInteger(value) && value >= min && value <= max
    ? undefined
    : `The ${what} must be a whole number from ${min} to ${ml(max)}.`;
}

export const sumMl = (drinks: readonly { ml: number }[]) => drinks.reduce((a, d) => a + d.ml, 0);

export function createWater(db: GritleafDB, options: RepoOptions = {}) {
  const drinks = createRepo(db, "water_log", options);
  const profiles = createRepo(db, "profile", options);

  return {
    async day(date: string): Promise<WaterDay> {
      const [rows, last, [profile]] = await Promise.all([
        db.water_log.where("date").equals(date).sortBy("id"),
        // Ids are in the order they were made.
        db.water_log
          .orderBy("id")
          .reverse()
          .filter((d) => !d.deleted)
          .first(),
        profiles.list(),
      ]);
      const live = rows.filter((d) => !d.deleted);
      return {
        drinks: live,
        total: sumMl(live),
        goal: profile?.water_goal_ml,
        glass: last?.ml ?? GLASS_ML,
      };
    },

    /** How much was drunk on each day with any. */
    async totals(): Promise<Map<string, number>> {
      const days = new Map<string, number>();
      for (const d of await drinks.list()) days.set(d.date, (days.get(d.date) ?? 0) + d.ml);
      return days;
    },

    add: (date: string, amount: number) => drinks.add({ date, ml: amount }),
    remove: (id: string) => drinks.remove(id),

    /** Adds a drink, if there is one, and sets the goal for a day or removes it: all or nothing. */
    save(date: string, amount: number | undefined, goal: number | undefined): Promise<void> {
      return db.transaction("rw", db.water_log, db.profile, db.outbox, async () => {
        if (amount !== undefined) await drinks.add({ date, ml: amount });
        const [profile] = await profiles.list();
        if (profile?.water_goal_ml === goal) return;
        if (profile) await profiles.update(profile.id, { water_goal_ml: goal });
        else await profiles.add({ water_goal_ml: goal });
      });
    },
  };
}
