import type { GritleafDB, SkippedMeal } from "./db.ts";
import { createRepo, type RepoOptions } from "./repo.ts";

/**
 * Skipping a meal for one day (#102): the day's goal drops by that meal's calories and
 * nothing moves to another meal (docs/design/README.md, meal-slot rule 4).
 */

/** The goal of a day with these meals skipped. Only the calories drop. */
export function goalWithout<G extends { kcal: number }>(
  goals: G | undefined,
  skipped: readonly SkippedMeal[],
): G | undefined {
  if (!goals || skipped.length === 0) return goals;
  return { ...goals, kcal: Math.max(0, goals.kcal - skipped.reduce((a, s) => a + s.kcal, 0)) };
}

export function createSkips(db: GritleafDB, options: RepoOptions = {}) {
  const skips = createRepo(db, "skipped_meal", options);
  const live = async (from: string, to: string) =>
    (await db.skipped_meal.where("date").between(from, to, true, true).toArray()).filter(
      (s) => !s.deleted,
    );

  return {
    /**
     * The skips that count, from one day up to and including another. One with food logged
     * at its meal after all doesn't, and a meal skipped on two devices counts once.
     */
    async between(from: string, to: string): Promise<SkippedMeal[]> {
      const rows = await live(from, to);
      if (rows.length === 0) return [];
      const key = (r: { date: string; meal: string }) => `${r.date} ${r.meal}`;
      const dates = [...new Set(rows.map((s) => s.date))];
      const logs = await db.food_log.where("date").anyOf(dates).toArray();
      const taken = new Set(logs.filter((l) => !l.deleted).map(key));
      return rows.filter((s) => !taken.has(key(s)) && taken.add(key(s)));
    },

    skip: (date: string, meal: string, kcal: number) => skips.add({ date, meal, kcal }),

    undo(date: string, meal: string): Promise<void> {
      return db.transaction("rw", db.skipped_meal, db.outbox, async () => {
        for (const s of await live(date, date)) if (s.meal === meal) await skips.remove(s.id);
      });
    },
  };
}
