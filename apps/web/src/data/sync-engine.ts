import { liveQuery } from "dexie";
import { SignedOutError, type Session } from "../auth/session.ts";
import type { GritleafDB } from "./db.ts";
import { createSyncRunner, type SyncStatus } from "./sync-runner.ts";
import { syncOnce, type SendSync, type SyncAnswer } from "./sync.ts";

/** Connects sync to the app (#39): the signed-in user, the server and this device's database. */

const TIMEOUT_MS = 30_000;

/** Sends sync requests for one person, and for nobody else who signs in meanwhile. */
export function sender(session: Session, userId: string): SendSync {
  return async (request) => {
    const token = await session.accessToken();
    if (session.getUser()?.id !== userId) throw new SignedOutError("Someone else signed in");
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // The next try gets a new token, or finds out that the session has ended.
    if (res.status === 401) session.dropAccessToken();
    if (!res.ok) throw new Error(`The server answered ${res.status}`);
    const answer = (await res.json()) as SyncAnswer;
    if (typeof answer.cursor !== "number" || !Array.isArray(answer.changes))
      throw new Error("The server's answer isn't one this version knows");
    return answer;
  };
}

/** Keeps syncing until the returned function is called. */
export function startSync({
  db,
  session,
  userId,
  onStatus,
  onNews,
}: {
  db: GritleafDB;
  session: Session;
  userId: string;
  onStatus: (status: SyncStatus) => void;
  /** Rows on this device changed because of another device. */
  onNews: () => void;
}): () => void {
  const send = sender(session, userId);
  const runner = createSyncRunner(async () => {
    // This sync may have waited for its turn, and the user may have left meanwhile.
    if (session.getUser()?.id !== userId) throw new SignedOutError("Nobody to sync for");
    if (await syncOnce(db, send, { account: userId })) onNews();
  });
  const stopStatus = runner.subscribe(() => onStatus(runner.getStatus()));
  // Every save adds to the outbox, in other tabs too.
  const outbox = liveQuery(() => db.outbox.count()).subscribe({
    next: (count) => {
      if (count > 0) runner.changed();
    },
    error: (cause: unknown) => console.error("Watching for changes failed", cause),
  });
  runner.start();
  return () => {
    stopStatus();
    outbox.unsubscribe();
    runner.stop();
  };
}
