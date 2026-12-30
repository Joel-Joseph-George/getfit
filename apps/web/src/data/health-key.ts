import { askServer } from "../auth/ask.ts";
import type { Session } from "../auth/session.ts";

/**
 * The key that lets a person's iPhone send its Apple Health numbers (#44). The server's
 * side is crates/api/src/health_data.rs; it keeps only a hash, so a key is seen once.
 */

const PATH = "/api/health-data";
const UNKNOWN = "The server's answer isn't one this version knows";

export interface HealthLink {
  connected: boolean;
  /** When numbers last came with the current key. */
  receivedAt: Date | undefined;
}

export async function readHealthLink(session: Session): Promise<HealthLink> {
  const answer = (await askServer(session, PATH)) as Record<string, unknown>;
  const { connected, received_at: received } = answer;
  if (typeof connected !== "boolean") throw new Error(UNKNOWN);
  return { connected, receivedAt: typeof received === "string" ? new Date(received) : undefined };
}

/** Makes a key. The one before it stops working. */
export async function makeHealthKey(session: Session): Promise<string> {
  const { key } = (await askServer(session, PATH, "PUT")) as Record<string, unknown>;
  if (typeof key !== "string") throw new Error(UNKNOWN);
  return key;
}

export const removeHealthKey = async (session: Session): Promise<void> => {
  await askServer(session, PATH, "DELETE");
};
