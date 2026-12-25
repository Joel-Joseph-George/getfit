import type { SyncAnswer, SyncChange, SyncRequest } from "../data/sync.ts";

/** Stands in for `/api/sync` in tests: the rules of crates/core/src/sync.rs in a few lines. */
export function fakeSyncServer(pageSize = 200) {
  const rows = new Map<string, SyncChange & { version: number }>();
  let version = 0;
  function answer({ cursor, changes }: SyncRequest): SyncAnswer {
    for (const change of changes) {
      version += 1;
      const key = `${change.table}/${change.row.id}`;
      const stored = rows.get(key);
      if (stored && stored.row.updated_at > change.row.updated_at) continue;
      rows.set(key, { ...change, version });
    }
    const newer = [...rows.values()]
      .filter((r) => r.version > cursor)
      .sort((a, b) => a.version - b.version);
    const page = newer.slice(0, pageSize);
    return {
      cursor: page.at(-1)?.version ?? cursor,
      changes: page.map(({ table, row }) => ({ table, row })),
      more: newer.length > pageSize,
      refused: [],
    };
  }
  return { answer, rows };
}
