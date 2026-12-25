import type { BaseRow, GritleafDB, OutboxEntry, UserTableName, UserTables } from "./db.ts";
import { LOCAL_USER_ID } from "./db.ts";
import { uuidv7 } from "./uuid.ts";

type Fields<R> = Omit<R, keyof BaseRow>;

export interface RepoOptions {
  userId?: string;
  now?: () => Date;
  newId?: () => string;
}

/**
 * Reads and writes one user table. Each write runs in a single transaction
 * with its outbox entry, so a row never changes without being queued for sync.
 */
export function createRepo<T extends UserTableName>(
  db: GritleafDB,
  table: T,
  options: RepoOptions = {},
) {
  type Row = UserTables[T];
  const { userId = LOCAL_USER_ID, now = () => new Date(), newId = uuidv7 } = options;
  // Dexie's per-table typings don't survive the generic lookup; this is the same table.
  const rows = db.table<Row, string>(table);

  async function write(op: OutboxEntry["op"], row: Row): Promise<Row> {
    await db.transaction("rw", rows, db.outbox, async () => {
      await rows.put(row);
      await db.outbox.add({ id: newId(), op, table, row_id: row.id, row, at: row.updated_at });
    });
    return row;
  }

  async function existing(id: string): Promise<Row> {
    const row = await rows.get(id);
    if (!row || row.deleted) throw new Error(`${table} ${id} not found`);
    return row;
  }

  /** Never before the row's last change, even if the clock was set back: the later one wins (#38). */
  function timeAfter(row: Row): string {
    const at = now().toISOString();
    return at > row.updated_at ? at : row.updated_at;
  }

  return {
    add(fields: Fields<Row>): Promise<Row> {
      const at = now().toISOString();
      const base: BaseRow = {
        id: newId(),
        user_id: userId,
        created_at: at,
        updated_at: at,
        deleted: false,
      };
      return write("insert", { ...fields, ...base } as Row);
    },

    async update(id: string, changes: Partial<Fields<Row>>): Promise<Row> {
      const row = await existing(id);
      return write("update", { ...row, ...changes, updated_at: timeAfter(row) });
    },

    /** Soft delete: the row stays (marked deleted) so the deletion can sync. */
    async remove(id: string): Promise<Row> {
      const row = await existing(id);
      return write("delete", { ...row, deleted: true, updated_at: timeAfter(row) });
    },

    /** A live row, or undefined if missing or deleted. */
    async get(id: string): Promise<Row | undefined> {
      const row = await rows.get(id);
      return row && !row.deleted ? row : undefined;
    },

    /** Live rows, oldest first (ids are time-ordered). */
    async list(): Promise<Row[]> {
      return rows.filter((r) => !r.deleted).toArray();
    },
  };
}

export type Repo<T extends UserTableName> = ReturnType<typeof createRepo<T>>;

/** Pending changes, oldest first. */
export function outboxEntries(db: GritleafDB): Promise<OutboxEntry[]> {
  return db.outbox.orderBy("id").toArray();
}
