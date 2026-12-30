import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "../auth/auth.tsx";
import type { SyncStatus } from "../data/sync-runner.ts";
import { isInUse } from "../lib/app-update.ts";

/**
 * Syncs while someone is signed in, and brings news from other devices onto the screen
 * (#39). Screens read their data when they open. So when news arrives, a page nobody has
 * touched is opened again; one in use may have a half-filled form, so there the user decides.
 */
interface SyncContextValue {
  /** Null while nobody is signed in. */
  status: SyncStatus | null;
  /** News that the page on screen doesn't show yet. */
  hasNews: boolean;
  /** Goes up when the page must read its data again. */
  version: number;
  showNews: () => void;
  /** Another page opened, which read the newest data. */
  newsSeen: () => void;
}

const nothing = () => {};
const SyncContext = createContext<SyncContextValue>({
  status: null,
  hasNews: false,
  version: 0,
  showNews: nothing,
  newsSeen: nothing,
});

export function SyncProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  // Not `user` from useAuth: the e2e tests' made-up user has no session to sync with.
  const userId = session?.getUser()?.id;
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [hasNews, setHasNews] = useState(false);
  const [version, setVersion] = useState(0);

  const newsSeen = useCallback(() => setHasNews(false), []);
  const showNews = useCallback(() => {
    setHasNews(false);
    setVersion((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!session || !userId) return;
    let live = true;
    let stop = nothing;
    // Loaded on demand: the first screen, and people without an account, don't need it.
    Promise.all([import("../data/sync-engine.ts"), import("../data/db.ts")]).then(
      ([{ startSync }, { getDb }]) => {
        if (!live) return;
        stop = startSync({
          db: getDb(),
          session,
          userId,
          onStatus: setStatus,
          onNews: () => (isInUse() ? setHasNews(true) : showNews()),
        });
      },
      (cause: unknown) => console.error("Sync didn't start", cause),
    );
    // Loaded on demand too. The clocks may have changed since the last time (#48).
    Promise.all([import("../data/reminders.ts"), import("../data/db.ts")])
      .then(([{ refreshReminders }, { getDb }]) =>
        live && navigator.onLine ? refreshReminders(getDb(), session) : undefined,
      )
      .catch((cause: unknown) => console.error("Checking the reminders failed", cause));
    return () => {
      live = false;
      stop();
      setStatus(null);
      setHasNews(false);
    };
  }, [session, userId, showNews]);

  const value = useMemo(
    () => ({ status, hasNews, version, showNews, newsSeen }),
    [status, hasNews, version, showNews, newsSeen],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export const useSync = () => useContext(SyncContext);
