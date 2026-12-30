import type { Session } from "./session.ts";

const TIMEOUT_MS = 15_000;

/** A request to Gritleaf's server for the signed-in user. Throws unless it worked. */
export async function askServer(
  session: Session,
  path: string,
  method = "GET",
  body?: object,
): Promise<unknown> {
  const token = await session.accessToken();
  const res = await fetch(path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 401) session.dropAccessToken();
  if (!res.ok) throw new Error(`The server answered ${res.status}`);
  return res.json();
}
