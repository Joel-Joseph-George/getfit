import { addDays, isoDate, shortDate } from "../lib/dates.ts";

/**
 * Reminders (#48): when they come and what they say. Used by the app and by the service
 * worker, which writes the text from this device's own data. The server only knows the times.
 */

export const KINDS = ["food", "weight", "workout"] as const;
export type Kind = (typeof KINDS)[number];

export interface Reminder {
  on: boolean;
  /** "HH:MM", on this device's clock. */
  times: string[];
  /** 0 = Monday. */
  days: number[];
}
export type Reminders = Record<Kind, Reminder>;

/** In the `meta` table. */
export const REMINDERS_KEY = "reminders";

export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const STARTER_REMINDERS: Reminders = {
  food: { on: false, times: ["14:00", "21:00"], days: EVERY_DAY },
  weight: { on: false, times: ["07:30"], days: [0] },
  workout: { on: false, times: ["18:00"], days: [0, 2, 4] },
};

/** A nudge can come this late: the server looks every 5 minutes, and a phone may be off for an hour. */
const LATE_MS = 75 * 60_000;
const WEEK_MINUTES = 7 * 24 * 60;

/** 0 = Monday. */
const dayOf = (date: Date) => (date.getDay() + 6) % 7;

/** The moment a clock on this device shows `time` on a date. */
const at = (date: string, time: string) => new Date(`${date}T${time}:00`);

/**
 * The times for the server: minutes since Monday 00:00 UTC. They change with the clocks
 * and when travelling, so the app works them out again each time it starts.
 */
export function utcMinutes(reminders: Reminders, now: Date): number[] {
  const today = isoDate(now);
  const minutes = new Set<number>();
  for (const { on, times, days } of Object.values(reminders)) {
    if (!on) continue;
    for (let ahead = 0; ahead < 7; ahead++) {
      const date = addDays(today, ahead);
      if (!days.includes(dayOf(at(date, "12:00")))) continue;
      for (const time of times) {
        // 1 January 1970 was a Thursday, three days after a Monday.
        const minute = Math.floor(at(date, time).getTime() / 60_000) + 3 * 24 * 60;
        minutes.add(minute % WEEK_MINUTES);
      }
    }
  }
  return [...minutes].sort((a, b) => a - b);
}

/** The reminders a nudge is about: the latest that came up just now, more if they share a time. */
export function dueNow(reminders: Reminders, now: Date): Kind[] {
  const today = isoDate(now);
  let latest = now.getTime() - LATE_MS;
  let kinds: Kind[] = [];
  for (const kind of KINDS) {
    const { on, times, days } = reminders[kind];
    if (!on) continue;
    // Yesterday too: a late one may arrive after midnight.
    for (const date of [addDays(today, -1), today]) {
      if (!days.includes(dayOf(at(date, "12:00")))) continue;
      for (const time of times) {
        const moment = at(date, time).getTime();
        if (moment > now.getTime() || moment < latest) continue;
        if (moment > latest) kinds = [];
        latest = moment;
        if (!kinds.includes(kind)) kinds.push(kind);
      }
    }
  }
  return kinds;
}

/** What this device knows when a nudge arrives. Dates are YYYY-MM-DD. */
export interface Facts {
  /** Meals with something logged today, in the order they were logged. */
  mealsToday: string[];
  lastWeight?: string | undefined;
  lastWorkout?: string | undefined;
}

export interface Message {
  title: string;
  body: string;
  /** The page it opens. */
  path: string;
}

/** For when this device can't tell what the nudge was about. */
export const PLAIN_MESSAGE: Message = {
  title: "Time to log",
  body: "Open Gritleaf to add your food, weight or workout.",
  path: "/",
};

/** Lock screens show this to anyone nearby, so it has no weights and no calories. */
export function messageFor(kind: Kind, facts: Facts, today: string): Message {
  /** Each push has to show something, also when there's nothing left to do. */
  const last = (date: string | undefined, done: string) => {
    if (date === today) return done;
    return date ? `Last time was ${shortDate(date, today)}.` : "This will be your first one.";
  };
  switch (kind) {
    case "food":
      return {
        title: "Log your food",
        body: facts.mealsToday.length
          ? `Logged today: ${facts.mealsToday.join(", ")}. Anything to add?`
          : "Nothing logged yet today.",
        path: "/food",
      };
    case "weight":
      return {
        title: "Log your weight",
        body: last(facts.lastWeight, "You've already logged it today."),
        path: "/progress",
      };
    case "workout":
      return {
        title: "Workout day",
        body: last(facts.lastWorkout, "You've already trained today."),
        path: "/gym",
      };
  }
}
