import type { Point } from "./body.ts";
import type { GritleafDB } from "./db.ts";

/**
 * Daily numbers from Apple Health (#44). The iPhone's shortcut sends them to the server
 * (crates/core/src/health.rs), and sync brings them here. The app only reads them.
 */

export const HEALTH_KINDS = [
  { kind: "steps", label: "Steps", unit: "steps" },
  { kind: "active_kcal", label: "Active energy", unit: "kcal" },
  { kind: "exercise_min", label: "Exercise", unit: "min" },
  { kind: "resting_hr", label: "Resting heart rate", unit: "bpm" },
] as const;
export type HealthKind = (typeof HEALTH_KINDS)[number]["kind"];

/** Each kind's days, oldest first. A day without a number is left out, not shown as 0. */
export type HealthData = Record<HealthKind, Point[]>;

export async function loadHealth(db: GritleafDB): Promise<HealthData> {
  const rows = (await db.health_day.orderBy("date").toArray()).filter((r) => !r.deleted);
  const points = (kind: HealthKind) =>
    rows.flatMap(({ date, [kind]: value }) => (value === undefined ? [] : [{ date, value }]));
  return Object.fromEntries(
    HEALTH_KINDS.map(({ kind }) => [kind, points(kind)]),
  ) as unknown as HealthData;
}
