import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createSession, isUser, SignedOutError, type Session, type User } from "./session.ts";

export interface AuthState {
  user: User | null;
  /** Null only outside an `AuthProvider`. */
  session: Session | null;
}

/**
 * Test-only sign-in bypass: e2e runs put a fake user in localStorage and the app treats
 * it as signed in. `__TEST_AUTH_BYPASS__` is `false` in production builds, so this whole
 * branch (and its storage key, the marker CI greps for) is removed from the bundle.
 */
export function readTestUser(storage: Pick<Storage, "getItem">): User | null {
  if (!__TEST_AUTH_BYPASS__) return null;
  const raw = storage.getItem("gritleaf-test-auth-bypass");
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isUser(parsed)) return parsed;
  } catch {
    // Malformed value: treat as signed out.
  }
  return null;
}

const AuthContext = createContext<AuthState>({ user: null, session: null });

export function AuthProvider({
  children,
  storage = globalThis.localStorage,
}: {
  children: ReactNode;
  storage?: Storage;
}) {
  const [testUser] = useState(() => readTestUser(storage));
  const [session] = useState(() => createSession({ storage }));
  const user = useSyncExternalStore(session.subscribe, session.getUser);

  useEffect(() => {
    // Someone who was signed in last time may not be any more. Offline, that has to wait.
    if (!session.getUser() || !navigator.onLine) return;
    session.accessToken().catch((cause: unknown) => {
      if (!(cause instanceof SignedOutError)) console.error("Checking the session failed", cause);
    });
  }, [session]);

  return (
    <AuthContext.Provider value={{ user: testUser ?? user, session }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  return useContext(AuthContext);
}
