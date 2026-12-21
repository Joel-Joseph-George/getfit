import { createContext, useContext, useState, type ReactNode } from "react";

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface AuthState {
  user: User | null;
}

/**
 * Test-only sign-in bypass. Real sign-in (Google, #35) doesn't exist yet; until then,
 * and afterwards for tests, e2e runs put a fake user in localStorage and the app treats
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

function isUser(value: unknown): value is User {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === "string" && typeof v.name === "string" && typeof v.email === "string";
}

const AuthContext = createContext<AuthState>({ user: null });

export function AuthProvider({
  children,
  storage = globalThis.localStorage,
}: {
  children: ReactNode;
  storage?: Pick<Storage, "getItem">;
}) {
  const [state] = useState<AuthState>(() => ({ user: readTestUser(storage) }));
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  return useContext(AuthContext);
}
