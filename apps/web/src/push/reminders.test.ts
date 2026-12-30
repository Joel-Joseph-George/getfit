import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  dueNow,
  EVERY_DAY,
  messageFor,
  STARTER_REMINDERS,
  utcMinutes,
  type Reminder,
  type Reminders,
} from "./reminders.ts";

const zone = process.env.TZ;
beforeEach(() => void (process.env.TZ = "Asia/Kolkata"));
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const on = (times: string[], days = EVERY_DAY): Reminder => ({ on: true, times, days });
const only = (some: Partial<Reminders>): Reminders => ({ ...STARTER_REMINDERS, ...some });
/** Minutes since Monday 00:00. */
const minute = (day: number, h: number, m = 0) => (day * 24 + h) * 60 + m;

describe("times for the server", () => {
  const monday = new Date("2026-12-28T06:00:00Z");

  it("are in UTC, on the day it is there", () => {
    // India is 5:30 ahead, so Monday 02:00 there is still Sunday in UTC.
    const reminders = only({ weight: on(["02:00", "07:30"], [0]) });
    expect(utcMinutes(reminders, monday)).toEqual([minute(0, 2), minute(6, 20, 30)]);
  });

  it("follow the clocks when they change", () => {
    process.env.TZ = "Europe/London";
    const reminders = only({ workout: on(["18:00"], [2]) });
    expect(utcMinutes(reminders, monday)).toEqual([minute(2, 18)]);
    expect(utcMinutes(reminders, new Date("2026-07-06T06:00:00Z"))).toEqual([minute(2, 17)]);
  });

  it("have no repeats, and nothing that's off", () => {
    expect(utcMinutes(STARTER_REMINDERS, monday)).toEqual([]);
    const reminders = only({ food: on(["08:00"]), weight: on(["08:00"]) });
    expect(utcMinutes(reminders, monday)).toHaveLength(7);
  });
});

describe("what a nudge is about", () => {
  const reminders = only({
    food: on(["14:00", "23:45"]),
    weight: on(["07:30"], [0]),
    workout: on(["14:00"], [0]),
  });
  /** On this device's clock; 28 December 2026 is a Monday. */
  const due = (at: string) => dueNow(reminders, new Date(`2026-12-${at}`));

  it("is the latest reminder, or more with the same time", () => {
    expect(due("28T07:34:00")).toEqual(["weight"]);
    expect(due("28T14:00:00")).toEqual(["food", "workout"]);
    expect(due("29T14:03:00")).toEqual(["food"]);
  });

  it("may come late, also after midnight", () => {
    expect(due("28T15:10:00")).toEqual(["food", "workout"]);
    expect(due("29T00:20:00")).toEqual(["food"]);
  });

  it("is unknown when nothing came up lately", () => {
    expect(due("28T13:59:00")).toEqual([]);
    expect(due("28T16:00:00")).toEqual([]);
    expect(dueNow(STARTER_REMINDERS, new Date("2026-12-28T14:00:00"))).toEqual([]);
  });
});

it("says what's logged, without numbers that others could read on a lock screen", () => {
  const today = "2026-12-28";
  const none = { mealsToday: [] };
  expect(messageFor("food", none, today).body).toBe("Nothing logged yet today.");
  expect(messageFor("food", { mealsToday: ["Breakfast", "Lunch"] }, today)).toEqual({
    title: "Log your food",
    body: "Logged today: Breakfast, Lunch. Anything to add?",
    path: "/food",
  });
  expect(messageFor("weight", none, today).body).toBe("This will be your first one.");
  expect(messageFor("weight", { ...none, lastWeight: "2026-12-21" }, today).body).toBe(
    "Last time was 21 Dec.",
  );
  expect(messageFor("weight", { ...none, lastWeight: today }, today).body).toBe(
    "You've already logged it today.",
  );
  expect(messageFor("workout", { ...none, lastWorkout: today }, today).body).toBe(
    "You've already trained today.",
  );
});
