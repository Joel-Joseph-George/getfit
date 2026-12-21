// Decides whether the test-only auth bypass is compiled into a build.
// Kept in its own file so the rule is unit-tested (see test-auth-mode.test.ts).

/** Vite modes that may include the bypass: local dev, Vitest and the e2e build used by CI. */
export const TEST_AUTH_MODES = ["development", "test", "e2e"] as const;

export function testAuthEnabled(mode: string, env: Record<string, string | undefined>): boolean {
  const allowed = (TEST_AUTH_MODES as readonly string[]).includes(mode);
  // A deploy must never ship the bypass, whatever mode it was given.
  if (allowed && env.CF_PAGES === "1") {
    throw new Error(
      `Refusing to build with the test auth bypass (mode "${mode}") on Cloudflare Pages`,
    );
  }
  return allowed;
}
