import { USER_TABLES } from "./backup.ts";
import {
  LOCAL_USER_ID,
  SYNC_CURSOR_KEY,
  SYNC_OWNER_KEY,
  type BaseRow,
  type GritleafDB,
  type OutboxEntry,
  type UserTableName,
} from "./db.ts";
import { createRepo } from "./repo.ts";

/**
 * One sync with the server (#39): send the outbox, take in what changed on other
 * devices. The server's rules are in crates/core/src/sync.rs. When to sync is up to
 * sync-runner.ts, and sync-engine.ts connects both to the app.
 */

export interface SyncChange {
  table: string;
  row: Omit<BaseRow, "user_id">;
}
export interface SyncRequest {
  cursor: number;
  changes: SyncChange[];
}
export interface SyncAnswer {
  cursor: number;
  changes: SyncChange[];
  /** There is more to fetch. */
  more: boolean;
  /** Changes the server will never take, by their place in the request. */
  refused: { index: number; reason: string }[];
}
/** Sends a request to the server. Throws when there is no answer. */
export type SendSync = (request: SyncRequest) => Promise<SyncAnswer>;

/** The most changes in one request: MAX_PUSH in crates/core/src/sync.rs. */
export const MAX_PUSH = 200;
/** In letters. The server takes 1 MB, and a letter can be up to 3 bytes. */
const MAX_LENGTH = 300_000;

/** This device has another person's data: sending it would mix two people's logs. */
export class OtherAccountError extends Error {}

const isUserTable = (name: string): name is UserTableName =>
  (USER_TABLES as string[]).includes(name);

const userTables = (db: GritleafDB) => USER_TABLES.map((name) => db.table<BaseRow, string>(name));

async function readCursor(db: GritleafDB): Promise<number> {
  const value = (await db.meta.get(SYNC_CURSOR_KEY))?.value;
  return typeof value === "number" ? value : 0;
}

/** The first account to sync gets what's on this device; no other account may, until it's deleted. */
function claim(db: GritleafDB, account: string): Promise<void> {
  return db.transaction("rw", db.meta, async () => {
    const owner = (await db.meta.get(SYNC_OWNER_KEY))?.value;
    if (owner === undefined) await db.meta.put({ key: SYNC_OWNER_KEY, value: account });
    else if (owner !== account) throw new OtherAccountError("This is another account's data");
  });
}

/** The oldest changes, as many as fit in one request. */
async function nextEntries(db: GritleafDB): Promise<OutboxEntry[]> {
  let entries = await db.outbox.orderBy("id").limit(MAX_PUSH).toArray();
  while (entries.length > 1 && JSON.stringify(entries).length > MAX_LENGTH)
    entries = entries.slice(0, Math.ceil(entries.length / 2));
  return entries;
}

/**
 * Sends and fetches until both sides have everything. Safe to stop and repeat at any
 * point. True if something here changed because of another device.
 */
export async function syncOnce(
  db: GritleafDB,
  send: SendSync,
  {
    account,
    userId = LOCAL_USER_ID,
    now = () => new Date(),
  }: { account: string; userId?: string; now?: () => Date },
): Promise<boolean> {
  let news = false;
  for (;;) {
    await claim(db, account);
    const cursor = await readCursor(db);
    const entries = await nextEntries(db);
    const changes = entries.map(({ table, row }) => ({ table, row }));
    const answer = await send({ cursor, changes });
    for (const { index, reason } of answer.refused) {
      // It would be refused every time, so it must not hold up the rest. The row
      // stays on this device.
      const { table, row_id } = entries[index]!;
      console.error(`The server refused ${table} ${row_id}: ${reason}`);
    }
    const sent = entries.map((e) => e.id);
    const changed = await takeIn(db, answer, { cursor, sent, userId });
    if (changed === undefined) continue;
    news ||= changed;
    if (answer.more || (await db.outbox.count()) > 0) continue;
    // Merging two profiles makes new changes to send.
    if (!(await keepOneProfile(db, { userId, now }))) return news;
  }
}

/**
 * Stores an answer in one transaction. True if that changed any row; undefined, with
 * nothing stored, if this device's data was replaced meanwhile.
 */
function takeIn(
  db: GritleafDB,
  answer: SyncAnswer,
  { cursor, sent, userId }: { cursor: number; sent: string[]; userId: string },
): Promise<boolean | undefined> {
  return db.transaction("rw", [...userTables(db), db.outbox, db.meta], async () => {
    if ((await readCursor(db)) !== cursor) return undefined;
    let changed = false;
    await db.outbox.bulkDelete(sent);
    // Changed again while the request was on its way: that newer change goes out next.
    const waiting = new Set((await db.outbox.toArray()).map((e) => `${e.table}/${e.row_id}`));
    for (const { table, row } of answer.changes) {
      // From a newer version. Skipping it would lose it, as the cursor moves on.
      if (!isUserTable(table)) throw new Error(`This version doesn't know "${table}"`);
      if (waiting.has(`${table}/${row.id}`)) continue;
      const rows = db.table<BaseRow, string>(table);
      // Our own changes come back too: those are no news.
      const known = await rows.get(row.id);
      if (known?.updated_at !== row.updated_at || known.deleted !== row.deleted) changed = true;
      await rows.put({ ...row, user_id: userId });
    }
    await db.meta.put({ key: SYNC_CURSOR_KEY, value: answer.cursor });
    return changed;
  });
}

/**
 * A person has one profile, but two devices used before signing in each made
 * their own. The one changed last stays, on every device. True if there were more.
 */
async function keepOneProfile(
  db: GritleafDB,
  options: { userId: string; now: () => Date },
): Promise<boolean> {
  const repo = createRepo(db, "profile", options);
  const [, ...others] = (await repo.list()).sort(
    (a, b) => b.updated_at.localeCompare(a.updated_at) || a.id.localeCompare(b.id),
  );
  for (const { id } of others) await repo.remove(id);
  return others.length > 0;
}
