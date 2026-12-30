import { Dexie } from "dexie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { EVERY_DAY, PLAIN_MESSAGE, REMINDERS_KEY, STARTER_REMINDERS } from "./reminders.ts";
import { handlePush, messagesNow, type WorkerEvent, type WorkerScope } from "./worker.ts";

const NOW = new Date("2026-12-28T14:02:00");

/** A service worker with one open page, or none. */
function worker(url?: string) {
  const listeners: Record<string, (event: WorkerEvent) => void> = {};
  const shown: [string, NotificationOptions][] = [];
  const page = url && { url, focus: vi.fn(async () => {}), navigate: vi.fn(async () => {}) };
  const openWindow = vi.fn(async () => {});
  const scope: WorkerScope = {
    addEventListener: (type, listener) => void (listeners[type] = listener),
    registration: { showNotification: async (title, o) => void shown.push([title, o]) },
    clients: { matchAll: async () => (page ? [page] : []), openWindow },
  };
  handlePush(scope, () => NOW);
  const send = async (type: string, notification?: WorkerEvent["notification"]) => {
    let work: Promise<unknown> | undefined;
    listeners[type]!({ waitUntil: (w) => (work = w), ...(notification ? { notification } : {}) });
    await work;
  };
  return { shown, page, openWindow, send };
}

beforeEach(async () => {
  const food = { on: true, times: ["14:00"], days: EVERY_DAY };
  const workout = { ...food };
  await getDb().meta.put({
    key: REMINDERS_KEY,
    value: { reminders: { ...STARTER_REMINDERS, food, workout } },
  });
});
afterEach(async () => {
  await Promise.all(getDb().tables.map((t) => t.clear()));
  vi.restoreAllMocks();
});

describe("a push", () => {
  it("shows what's due, from what this device has", async () => {
    const foods = createRepo(getDb(), "food_log");
    const workouts = createRepo(getDb(), "workout_session");
    const log = (meal: string, date = "2026-12-28") =>
      foods.add({
        date,
        meal,
        food_id: "f",
        name: "Appam",
        grams: 50,
        nutrition: { kcal: 1, protein_g: 0, carbs_g: 0, fat_g: 0 },
      });
    await log("Breakfast");
    await log("Breakfast");
    await foods.remove((await log("Lunch")).id);
    await log("Dinner", "2026-12-27");
    await workouts.add({ started_at: "2026-12-20T12:00:00.000Z" });
    const later = await workouts.add({ started_at: "2026-12-26T12:00:00.000Z" });
    await workouts.remove(later.id);

    const { shown, send } = worker();
    await send("push");
    expect(shown.map(([title, o]) => [title, o.body, o.tag, o.data])).toEqual([
      ["Log your food", "Logged today: Breakfast. Anything to add?", "/food", "/food"],
      ["Workout day", "Last time was 20 Dec.", "/gym", "/gym"],
    ]);
  });

  it("always shows something, also without settings or when reading fails", async () => {
    await getDb().meta.clear();
    const { shown, send } = worker();
    await send("push");
    expect(shown.map(([title]) => title)).toEqual([PLAIN_MESSAGE.title]);

    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new Error("no storage");
    });
    await send("push");
    expect(shown).toHaveLength(2);
    expect(error).toHaveBeenCalled();
  });

  it("doesn't make a database where there is none", async () => {
    await expect(messagesNow(NOW, "missing")).rejects.toThrow();
    expect(await Dexie.exists("missing")).toBe(false);
  });
});

describe("tapping a notification", () => {
  const tap = (data: unknown) => ({ close: vi.fn(), data });

  it("opens the app on the right page", async () => {
    const { openWindow, send } = worker();
    const notification = tap("/food");
    await send("notificationclick", notification);
    expect(notification.close).toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledWith("/food");
    await send("notificationclick", tap(undefined));
    expect(openWindow).toHaveBeenLastCalledWith("/");
  });

  it("goes to the app that's open, and leaves the right page as it is", async () => {
    const { page, openWindow, send } = worker("https://app.example/food");
    await send("notificationclick", tap("/food"));
    if (!page) throw new Error("no page");
    expect(page.focus).toHaveBeenCalledOnce();
    expect(page.navigate).not.toHaveBeenCalled();
    await send("notificationclick", tap("/gym"));
    expect(page.navigate).toHaveBeenCalledWith("/gym");
    expect(openWindow).not.toHaveBeenCalled();
  });
});
