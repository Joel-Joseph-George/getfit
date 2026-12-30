import type { FoodLog, MetaRow, WeightEntry, WorkoutSession } from "../data/db.ts";
import { isoDate } from "../lib/dates.ts";
import {
  dueNow,
  messageFor,
  PLAIN_MESSAGE,
  REMINDERS_KEY,
  type Facts,
  type Message,
  type Reminders,
} from "./reminders.ts";

/**
 * The service worker's part of reminders (#48): shows a notification when the server
 * nudges, and opens the right page when it's tapped. scripts/push-worker.ts makes it one
 * small file that the generated service worker loads, so it reads the database without Dexie.
 */

/** What this needs of a service worker. TypeScript can't mix its types with the page's. */
export interface WorkerScope {
  addEventListener(type: string, listener: (event: WorkerEvent) => void): void;
  registration: { showNotification(title: string, options: NotificationOptions): Promise<void> };
  clients: {
    matchAll(options: object): Promise<Pick<OpenPage, "url" | "focus" | "navigate">[]>;
    openWindow(url: string): Promise<unknown>;
  };
}
interface OpenPage {
  url: string;
  focus(): Promise<unknown>;
  navigate(url: string): Promise<unknown>;
}
export interface WorkerEvent {
  waitUntil(work: Promise<unknown>): void;
  /** Only when a notification was tapped. */
  notification?: { close(): void; data: unknown };
}

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error!);
  });

/** Opens the app's database as it is. If there is none, it must not make one: that's Dexie's work. */
function openExisting(name: string): Promise<IDBDatabase> {
  const request = indexedDB.open(name);
  request.onupgradeneeded = () => request.transaction!.abort();
  return done(request);
}

/** The newest row by an index, leaving out deleted ones. */
function newest<T extends { deleted: boolean }>(index: IDBIndex): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = index.openCursor(null, "prev");
    request.onerror = () => reject(request.error!);
    request.onsuccess = () => {
      const cursor = request.result;
      const row = cursor?.value as T | undefined;
      if (cursor && row?.deleted) cursor.continue();
      else resolve(row);
    };
  });
}

/** What to show now, from this device's own data. */
export async function messagesNow(now: Date, name = "gritleaf"): Promise<Message[]> {
  const db = await openExisting(name);
  try {
    const read = db.transaction(["meta", "food_log", "weight_entry", "workout_session"]);
    const index = (table: string, by: string) => read.objectStore(table).index(by);
    const today = isoDate(now);
    const [saved, logs, weight, workout] = await Promise.all([
      done<MetaRow | undefined>(read.objectStore("meta").get(REMINDERS_KEY)),
      done<FoodLog[]>(index("food_log", "date").getAll(today)),
      newest<WeightEntry>(index("weight_entry", "date")),
      newest<WorkoutSession>(index("workout_session", "started_at")),
    ]);
    if (!saved) return [];
    const eaten = logs.filter((l) => !l.deleted).sort((a, b) => a.id.localeCompare(b.id));
    const facts: Facts = {
      mealsToday: [...new Set(eaten.map((l) => l.meal))],
      lastWeight: weight?.date,
      lastWorkout: workout && isoDate(new Date(workout.started_at)),
    };
    const { reminders } = saved.value as { reminders: Reminders };
    return dueNow(reminders, now).map((kind) => messageFor(kind, facts, today));
  } finally {
    // An open connection would hold up the app's next database update.
    db.close();
  }
}

async function notify(scope: WorkerScope, now: Date): Promise<void> {
  let messages: Message[] = [];
  try {
    messages = await messagesNow(now);
  } catch (cause) {
    console.error("Reading what to remind of failed", cause);
  }
  // Browsers stop sending to an app that gets a push and shows nothing.
  if (!messages.length) messages = [PLAIN_MESSAGE];
  for (const { title, body, path } of messages)
    await scope.registration.showNotification(title, {
      body,
      // The next one about the same thing takes its place.
      tag: path,
      icon: "/icons/icon-192.png",
      data: path,
    });
}

/** Goes to the app if it's open, else opens it. */
async function openApp(scope: WorkerScope, path: string): Promise<void> {
  const [page] = await scope.clients.matchAll({ type: "window" });
  if (!page) return void (await scope.clients.openWindow(path));
  await page.focus();
  // Loading the page it already shows would lose what's half typed there.
  if (new URL(page.url).pathname !== path) await page.navigate(path);
}

export function handlePush(scope: WorkerScope, now = () => new Date()): void {
  scope.addEventListener("push", (event) => event.waitUntil(notify(scope, now())));
  scope.addEventListener("notificationclick", (event) => {
    event.notification!.close();
    const path = event.notification!.data;
    event.waitUntil(openApp(scope, typeof path === "string" ? path : "/"));
  });
}
