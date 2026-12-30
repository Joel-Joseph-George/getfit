import type { Session } from "../auth/session.ts";
import { REMINDERS_KEY, STARTER_REMINDERS, utcMinutes, type Reminders } from "../push/reminders.ts";
import type { GritleafDB } from "./db.ts";

/**
 * Turning reminders on and off for this device (#48). The browser gives an address that
 * the server can send nudges to; the server's side is crates/api/src/push.rs.
 */

const TIMEOUT_MS = 15_000;

/** The user, or a rule on this device, doesn't allow notifications. */
export class BlockedError extends Error {}

/** What the server was told last, to notice when it needs an update. */
interface Sent {
  endpoint: string;
  minutes: number[];
  userId: string;
}
interface Saved {
  reminders: Reminders;
  sent?: Sent;
}

type Db = Pick<GritleafDB, "meta">;

async function readSaved(db: Db): Promise<Saved> {
  const row = await db.meta.get(REMINDERS_KEY);
  return (row?.value as Saved | undefined) ?? { reminders: STARTER_REMINDERS };
}
const write = (db: Db, value: Saved) => db.meta.put({ key: REMINDERS_KEY, value });

export const readReminders = async (db: Db): Promise<Reminders> => (await readSaved(db)).reminders;

export type Support = "ready" | "blocked" | "unsupported";

/** Can this browser show reminders? On an iPhone only the installed app can. */
export async function pushSupport(): Promise<Support> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  // `ready` would wait forever where the app has no service worker, as in development.
  return (await navigator.serviceWorker.getRegistration()) ? "ready" : "unsupported";
}

async function ask(session: Session, method: string, body?: object): Promise<unknown> {
  const token = await session.accessToken();
  const res = await fetch("/api/push", {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401) session.dropAccessToken();
  if (!res.ok) throw new Error(`The server answered ${res.status}`);
  return res.json();
}

const text = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

/** This browser's address for nudges: the one it has, or a new one. */
async function subscribe(session: Session): Promise<PushSubscription> {
  const { pushManager } = await navigator.serviceWorker.ready;
  const { key } = (await ask(session, "GET")) as { key: string };
  const existing = await pushManager.getSubscription();
  const madeWith = existing?.options.applicationServerKey;
  if (existing && madeWith && text(madeWith) === key) return existing;
  // Made for another key, so the server couldn't use it.
  await existing?.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Tells the server this device's times, if it doesn't know them yet. */
async function send(db: Db, session: Session, reminders: Reminders, now: Date): Promise<void> {
  const { sent } = await readSaved(db);
  const { endpoint } = await subscribe(session);
  const next: Sent = {
    endpoint,
    minutes: utcMinutes(reminders, now),
    userId: session.getUser()!.id,
  };
  if (JSON.stringify(sent) !== JSON.stringify(next))
    await ask(session, "PUT", { endpoint, minutes: next.minutes });
  await write(db, { reminders, sent: next });
}

/** Gives up the address. Keeps only the choices, if there are any to keep. */
async function forget(db: Db, reminders?: Reminders): Promise<void> {
  if (reminders) await write(db, { reminders });
  else await db.meta.delete(REMINDERS_KEY);
  const registration = await navigator.serviceWorker?.getRegistration();
  await (await registration?.pushManager?.getSubscription())?.unsubscribe();
}

/** Tells the server to stop, then forgets the address. */
async function stop(db: Db, session: Session, reminders?: Reminders): Promise<void> {
  const { sent } = await readSaved(db);
  if (sent) await ask(session, "DELETE", { endpoint: sent.endpoint });
  await forget(db, reminders);
}

/** Saves the choices. Call it straight from a tap: browsers only ask for permission then. */
export async function saveReminders(
  db: Db,
  session: Session,
  reminders: Reminders,
  now = new Date(),
): Promise<void> {
  if (!utcMinutes(reminders, now).length) return stop(db, session, reminders);
  if ((await Notification.requestPermission()) !== "granted")
    throw new BlockedError("Notifications aren't allowed");
  await send(db, session, reminders, now);
}

/** Turns everything off, for signing out: the next person here chooses for themself. */
export const endReminders = async (db: Db, session: Session): Promise<void> => {
  if ((await readSaved(db)).sent) await stop(db, session);
};

/** After the account was deleted, and with it all the server knew. */
export const forgetReminders = (db: Db): Promise<void> => forget(db);

/**
 * At the start of the app: the clocks may have changed, the user may have travelled, or
 * the browser may have replaced its address.
 */
export async function refreshReminders(db: Db, session: Session, now = new Date()): Promise<void> {
  const { reminders, sent } = await readSaved(db);
  if (!sent) return;
  // Someone else's choices, from before their session ended.
  if (sent.userId !== session.getUser()?.id) return forgetReminders(db);
  if ((await pushSupport()) !== "ready" || Notification.permission !== "granted") return;
  await send(db, session, reminders, now);
}
