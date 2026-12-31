import { isoDate } from "../lib/dates.ts";
import { createBody, type Point, type Units } from "./body.ts";
import type { GritleafDB } from "./db.ts";
import { createFoodLog, type DayTotal } from "./food-log.ts";
import type { Macros } from "./foods.ts";
import { loadHealth } from "./health.ts";
import { createRepo } from "./repo.ts";
import { createWorkouts, type SessionSummary } from "./workouts.ts";

/** Everything on this device, by day, for the calendar (#102). */

export interface CalendarDay {
  food?: DayTotal;
  /** Finished ones, the first of the day first. */
  workouts: SessionSummary[];
  weight_kg?: number;
  steps?: number;
}

export interface CalendarData {
  days: ReadonlyMap<string, CalendarDay>;
  goals: Macros | undefined;
  units: Units;
}

export async function loadCalendar(db: GritleafDB): Promise<CalendarData> {
  const [food, history, body, health, [profile]] = await Promise.all([
    createFoodLog(db).days(),
    createWorkouts(db).history(),
    createBody(db).load(),
    loadHealth(db),
    createRepo(db, "profile").list(),
  ]);
  const days = new Map<string, CalendarDay>();
  const day = (date: string) => {
    let found = days.get(date);
    if (!found) days.set(date, (found = { workouts: [] }));
    return found;
  };
  const each = (points: readonly Point[], set: (d: CalendarDay, value: number) => void) =>
    points.forEach((p) => set(day(p.date), p.value));
  for (const total of food) day(total.date).food = total;
  // On the local day it started, as everywhere else.
  for (const s of history) day(isoDate(new Date(s.session.started_at))).workouts.push(s);
  for (const d of days.values())
    d.workouts.sort((a, b) => a.session.started_at.localeCompare(b.session.started_at));
  each(body.weight, (d, value) => (d.weight_kg = value));
  each(health.steps, (d, value) => (d.steps = value));
  return { days, goals: profile?.macro_targets, units: body.units };
}
