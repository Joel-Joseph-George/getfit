import { askServer } from "../auth/ask.ts";
import type { Session } from "../auth/session.ts";

/**
 * Invite links (#43), for the people who run Gritleaf. The server's side is
 * crates/api/src/invites.rs; it keeps only a hash, so a link is seen once. The code is
 * after the "#", which browsers don't send when they open a page, so no log has it.
 */

const PATH = "/api/invites";
const JOIN_PATH = "/join";
const UNKNOWN = "The server's answer isn't one this version knows";

export interface Invite {
  expiresAt: Date;
  /** How many more people can join with it. */
  placesLeft: number;
}
export interface Friend {
  id: string;
  name: string;
  email: string;
  joinedAt: Date;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function readInvite(value: unknown): Invite {
  if (!isObject(value)) throw new Error(UNKNOWN);
  const { expires_at: seconds, places_left: placesLeft } = value;
  if (typeof seconds !== "number" || typeof placesLeft !== "number") throw new Error(UNKNOWN);
  return { expiresAt: new Date(seconds * 1000), placesLeft };
}

function readFriend(value: unknown): Friend {
  if (!isObject(value)) throw new Error(UNKNOWN);
  const { id, name, email, invited_at: at } = value;
  if (
    typeof id !== "string" ||
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof at !== "string"
  )
    throw new Error(UNKNOWN);
  return { id, name, email, joinedAt: new Date(at) };
}

/** The link that works now, if any, and everyone who joined with one. */
export async function readInvites(
  session: Session,
): Promise<{ invite: Invite | undefined; friends: Friend[] }> {
  const answer = await askServer(session, PATH);
  if (!isObject(answer) || !Array.isArray(answer.friends)) throw new Error(UNKNOWN);
  return {
    invite: answer.link ? readInvite(answer.link) : undefined,
    friends: answer.friends.map(readFriend),
  };
}

/** Makes a link. The one before it stops working. */
export async function makeInvite(
  session: Session,
  origin = window.location.origin,
): Promise<{ invite: Invite; link: string }> {
  const answer = await askServer(session, PATH, "POST");
  if (!isObject(answer) || typeof answer.code !== "string") throw new Error(UNKNOWN);
  return { invite: readInvite(answer), link: `${origin}${JOIN_PATH}#${answer.code}` };
}

export const stopInvite = async (session: Session): Promise<void> => {
  await askServer(session, PATH, "DELETE");
};

/** Signs a friend out everywhere. Also stops the link, or they could come straight back. */
export const removeFriend = async (session: Session, id: string): Promise<void> => {
  await askServer(session, `${PATH}/remove`, "POST", { id });
};
