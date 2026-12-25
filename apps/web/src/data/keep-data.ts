import { getDb, type GritleafDB } from "./db.ts";

/**
 * Asking the browser not to clear our data when space runs low (#41). Until
 * sync exists, this device has the only copy.
 */

type Storage = Partial<Pick<StorageManager, "persist" | "persisted">> | undefined;

/** "kept" once the browser has agreed; "unsupported" where it can't be asked. */
export type KeepState = "kept" | "not-kept" | "unsupported";

const browserStorage = (): Storage => globalThis.navigator?.storage;

export async function keepState(storage = browserStorage()): Promise<KeepState> {
  if (!storage?.persist || !storage.persisted) return "unsupported";
  return (await storage.persisted()) ? "kept" : "not-kept";
}

export async function askToKeep(storage = browserStorage()): Promise<KeepState> {
  const state = await keepState(storage);
  if (state !== "not-kept") return state;
  return (await storage!.persist!()) ? "kept" : "not-kept";
}

/**
 * At startup: asks once there is something to lose. Most browsers decide without
 * a word, and may say yes later, so it's worth asking on each start. Firefox asks
 * the user, who then has a reason to agree.
 */
export async function keepLoggedData(db: GritleafDB = getDb(), storage = browserStorage()) {
  // The outbox holds the changes that exist only on this device.
  if ((await db.outbox.count()) > 0) await askToKeep(storage);
}
