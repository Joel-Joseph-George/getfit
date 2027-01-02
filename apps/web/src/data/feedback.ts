import { askServer } from "../auth/ask.ts";
import type { Session } from "../auth/session.ts";
import { uuidv7 } from "./uuid.ts";

/**
 * Notes about the app (#164). Anyone signed in can send one; the people who run Gritleaf
 * read them. The server's side is crates/api/src/feedback.rs.
 */

const PATH = "/api/feedback";
const UNKNOWN = "The server's answer isn't one this version knows";
export const DRAFT_KEY = "gritleaf.feedback";
/** The server takes no more. */
export const MAX_TEXT = 2000;

/** A note that isn't sent yet. Kept on the device, so a lost connection doesn't lose it. */
export interface Draft {
  /** The server knows by this that a note sent again is the same one. */
  id: string;
  text: string;
  /** The page it's about; unknown after a reload. */
  page: string | undefined;
}
export interface Note {
  id: string;
  name: string;
  text: string;
  page: string | undefined;
  version: string;
  sentAt: Date;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export const newDraft = (page: string | undefined): Draft => ({ id: uuidv7(), text: "", page });

/** The note that was being written, if there is one. */
export function readDraft(storage: Pick<Storage, "getItem">): Draft | undefined {
  try {
    const value: unknown = JSON.parse(storage.getItem(DRAFT_KEY) ?? "null");
    if (!isObject(value)) return undefined;
    const { id, text, page } = value;
    if (typeof id !== "string" || typeof text !== "string") return undefined;
    return { id, text, page: typeof page === "string" ? page : undefined };
  } catch {
    return undefined; // Damaged, or the browser allows no storage.
  }
}

/** Keeps the note, or forgets it when it's empty. */
export function saveDraft(storage: Pick<Storage, "setItem" | "removeItem">, draft: Draft): void {
  try {
    if (draft.text) storage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else storage.removeItem(DRAFT_KEY);
  } catch {
    // Not kept; it's still on the screen.
  }
}

export async function sendFeedback(
  session: Session,
  { id, text, page }: Draft,
  version = __APP_VERSION__,
): Promise<void> {
  await askServer(session, PATH, "POST", { id, text, page: page ?? null, version });
}

function readNote(value: unknown): Note {
  if (!isObject(value)) throw new Error(UNKNOWN);
  const { id, name, text, page, version, created_at: seconds } = value;
  if (
    typeof id !== "string" ||
    typeof text !== "string" ||
    typeof version !== "string" ||
    typeof seconds !== "number"
  )
    throw new Error(UNKNOWN);
  return {
    id,
    name: typeof name === "string" ? name : "Someone",
    text,
    page: typeof page === "string" ? page : undefined,
    version,
    sentAt: new Date(seconds * 1000),
  };
}

/** Everyone's notes, the newest first. */
export async function readFeedback(session: Session): Promise<Note[]> {
  const answer = await askServer(session, PATH);
  if (!isObject(answer) || !Array.isArray(answer.notes)) throw new Error(UNKNOWN);
  return answer.notes.map(readNote);
}

export const removeFeedback = async (session: Session, id: string): Promise<void> => {
  await askServer(session, `${PATH}/remove`, "POST", { id });
};
