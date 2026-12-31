import { addDays, isIsoDate } from "../lib/dates.ts";
import { round2 } from "../lib/numbers.ts";
import { CM_PER_INCH, KG_PER_LB } from "../lib/targets.ts";
import type { GritleafDB, Measurement, Profile, WeightEntry } from "./db.ts";
import { createRepo, type RepoOptions } from "./repo.ts";

/** Body weight and measurements over time (#31), one value a day for each, and the goal weight (#102). */

/** A value on a day. Always metric; `toShown` converts for people who use pounds and inches. */
export interface Point {
  date: string;
  value: number;
}

export type Units = NonNullable<Profile["units"]>;

export const MEASURES = [
  { kind: "waist", label: "Waist" },
  { kind: "chest", label: "Chest" },
  { kind: "hips", label: "Hips" },
  { kind: "upper_arm", label: "Upper arm" },
  { kind: "thigh", label: "Thigh" },
  { kind: "calf", label: "Calf" },
  { kind: "neck", label: "Neck" },
  { kind: "body_fat", label: "Body fat" },
] as const;
export type MeasureKind = (typeof MEASURES)[number]["kind"];
/** "weight" or one of the measurements. */
export type BodyKind = "weight" | MeasureKind;

export function unitOf(kind: BodyKind, units: Units): string {
  if (kind === "body_fat") return "%";
  if (kind === "weight") return units === "metric" ? "kg" : "lb";
  return units === "metric" ? "cm" : "in";
}

const factor = (kind: BodyKind, units: Units) =>
  units === "metric" || kind === "body_fat" ? 1 : kind === "weight" ? KG_PER_LB : CM_PER_INCH;

/** Stored (metric) → the user's unit, to one decimal. */
export const toShown = (value: number, kind: BodyKind, units: Units) =>
  Math.round((value / factor(kind, units)) * 10) / 10;
/** The user's unit → stored. Two decimals, so "160.5 lb" comes back as typed. */
export const toStored = (value: number, kind: BodyKind, units: Units) =>
  round2(value * factor(kind, units));

/** App limits (metric): wide enough for any adult, tight enough to catch a typo. */
const LIMITS = { weight: [30, 300], body_fat: [2, 70], length: [10, 250] } as const;

/** What's wrong with a typed value, in words for the user. */
export function valueProblem(value: number, kind: BodyKind, units: Units): string | undefined {
  const [min, max] = LIMITS[kind === "weight" || kind === "body_fat" ? kind : "length"];
  const stored = toStored(value, kind, units);
  if (stored >= min && stored <= max) return undefined;
  const name = kind === "weight" ? "Weight" : MEASURES.find((m) => m.kind === kind)!.label;
  const unit = unitOf(kind, units);
  const range = [min, max].map((n) => Math.round(toShown(n, kind, units))).join(" to ");
  return `${name} should be from ${range} ${unit}.`;
}

export function dateProblem(date: string, today: string): string | undefined {
  if (!isIsoDate(date)) return "Choose a date.";
  return date > today ? "That date is in the future." : undefined;
}

/**
 * The average of each point and the ones in the six days before it. Days with
 * no value are skipped, not guessed.
 */
export function movingAverage(points: readonly Point[], days = 7): Point[] {
  return points.map(({ date }) => {
    const from = addDays(date, 1 - days);
    const near = points.filter((p) => p.date >= from && p.date <= date);
    return { date, value: round2(near.reduce((t, p) => t + p.value, 0) / near.length) };
  });
}

/** Rows → one point a day, oldest first. If a day has several rows, the newest wins. */
function byDay<R extends { id: string; date: string }>(rows: R[], value: (r: R) => number) {
  const days = new Map<string, number>();
  for (const r of [...rows].sort((a, b) => a.id.localeCompare(b.id))) days.set(r.date, value(r));
  return [...days]
    .map(([date, v]): Point => ({ date, value: v }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface BodyData {
  units: Units;
  weight: Point[];
  measurements: Record<MeasureKind, Point[]>;
}

export function createBody(db: GritleafDB, options: RepoOptions = {}) {
  const profiles = createRepo(db, "profile", options);
  const weights = createRepo(db, "weight_entry", options);
  const measurements = createRepo(db, "measurement", options);

  /** Makes `value` the only one among `rows` (a day's); undefined removes them. */
  async function setOnly<R extends { id: string }>(
    rows: R[],
    value: number | undefined,
    write: {
      add: (value: number) => Promise<unknown>;
      update: (id: string, value: number) => Promise<unknown>;
      remove: (id: string) => Promise<unknown>;
    },
  ) {
    const [first, ...extra] = rows;
    if (value === undefined) {
      if (first) await write.remove(first.id);
    } else if (first) await write.update(first.id, value);
    else await write.add(value);
    for (const r of extra) await write.remove(r.id);
  }

  return {
    async load(): Promise<BodyData> {
      const [profileRows, weightRows, measureRows] = await Promise.all([
        profiles.list(),
        weights.list(),
        measurements.list(),
      ]);
      const series = (kind: MeasureKind) =>
        byDay<Measurement>(
          measureRows.filter((m) => m.kind === kind),
          (m) => m.value,
        );
      return {
        units: profileRows[0]?.units ?? "metric",
        weight: byDay<WeightEntry>(weightRows, (w) => w.weight_kg),
        measurements: Object.fromEntries(
          MEASURES.map(({ kind }) => [kind, series(kind)]),
        ) as BodyData["measurements"],
      };
    },

    /** Sets a day's weight (kg), or removes it. */
    setWeight(date: string, value: number | undefined): Promise<void> {
      return db.transaction("rw", db.weight_entry, db.outbox, async () => {
        const rows = await db.weight_entry.where("date").equals(date).toArray();
        await setOnly(
          rows.filter((r) => !r.deleted),
          value,
          {
            add: (weight_kg) => weights.add({ date, weight_kg }),
            update: (id, weight_kg) => weights.update(id, { weight_kg }),
            remove: (id) => weights.remove(id),
          },
        );
      });
    },

    /** Sets the goal weight (kg) and the day it counts from, or removes it. */
    setGoalWeight(goal: { kg: number; on: string } | undefined): Promise<void> {
      const fields = { target_weight_kg: goal?.kg, target_weight_on: goal?.on };
      return db.transaction("rw", db.profile, db.outbox, async () => {
        const [profile] = await profiles.list();
        if (profile) await profiles.update(profile.id, fields);
        else if (goal) await profiles.add(fields);
      });
    },

    /** Sets a day's measurements, all or none. Kinds that aren't in `values` are removed. */
    setMeasurements(date: string, values: Partial<Record<MeasureKind, number>>): Promise<void> {
      return db.transaction("rw", db.measurement, db.outbox, async () => {
        const rows = await db.measurement.where("date").equals(date).toArray();
        for (const { kind } of MEASURES)
          await setOnly(
            rows.filter((r) => !r.deleted && r.kind === kind),
            values[kind],
            {
              add: (value) => measurements.add({ date, kind, value }),
              update: (id, value) => measurements.update(id, { value }),
              remove: (id) => measurements.remove(id),
            },
          );
      });
    },
  };
}

export type BodyStore = ReturnType<typeof createBody>;
