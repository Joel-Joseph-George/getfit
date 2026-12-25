import { USER_TABLES } from "./backup.ts";
import {
  LOCAL_USER_ID,
  SYNC_CURSOR_KEY,
  type BaseRow,
  type GritleafDB,
  type UserTableName,
} from "./db.ts";
import { createRepo } from "./repo.ts";

/**
 * One sync with the server (#39): send the outbox, take in what changed on other
 * devices. The server's rules are in crates/core/src/sync.rs. When to sync is up to
 * sync-runner.ts. Nothing calls either yet: that needs sign-in (#35).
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

const isUserTable = (name: string): name is UserTableName =>
  (USER_TABLES as string[]).includes(name);

const userTables = (db: GritleafDB) => USER_TABLES.map((name) => db.table<BaseRow, string>(name));

async function readCursor(db: GritleafDB): Promise<number> {
  const value = (await db.meta.get(SYNC_CURSOR_KEY))?.value;
  return typeof value === "number" ? value : 0;
}

/** Sends and fetches until both sides have everything. Safe to stop and repeat at any point. */
export async function syncOnce(
  db: GritleafDB,
  send: SendSync,
  { userId = LOCAL_USER_ID, now = () => new Date() } = {},
): Promise<void> {
  for (;;) {
    const cursor = await readCursor(db);
    const entries = await db.outbox.orderBy("id").limit(MAX_PUSH).toArray();
    const changes = entries.map(({ table, row }) => ({ table, row }));
    const answer = await send({ cursor, changes });
    for (const { index, reason } of answer.refused) {
      // It would be refused every time, so it must not hold up the rest. The row
      // stays on this device.
      const { table, row_id } = entries[index]!;
      console.error(`The server refused ${table} ${row_id}: ${reason}`);
    }
    const sent = entries.map((e) => e.id);
    if (!(await takeIn(db, answer, { cursor, sent, userId }))) continue;
    if (answer.more || (await db.outbox.count()) > 0) continue;
    // Merging two profiles makes new changes to send.
    if (!(await keepOneProfile(db, { userId, now }))) return;
  }
}

/** Stores an answer in one transaction. False if this device's data was replaced meanwhile. */
function takeIn(
  db: GritleafDB,
  answer: SyncAnswer,
  { cursor, sent, userId }: { cursor: number; sent: string[]; userId: string },
): Promise<boolean> {
  return db.transaction("rw", [...userTables(db), db.outbox, db.meta], async () => {
    if ((await readCursor(db)) !== cursor) return false;
    await db.outbox.bulkDelete(sent);
    // Changed again while the request was on its way: that newer change goes out next.
    const waiting = new Set((await db.outbox.toArray()).map((e) => `${e.table}/${e.row_id}`));
    for (const { table, row } of answer.changes) {
      // From a newer version. Skipping it would lose it, as the cursor moves on.
      if (!isUserTable(table)) throw new Error(`This version doesn't know "${table}"`);
      if (waiting.has(`${table}/${row.id}`)) continue;
      await db.table<BaseRow, string>(table).put({ ...row, user_id: userId });
    }
    await db.meta.put({ key: SYNC_CURSOR_KEY, value: answer.cursor });
    return true;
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
