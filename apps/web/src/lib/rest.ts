/**
 * Rest between sets (#102): how long for each exercise, and the rest that's running. Kept on
 * this device, so a rest goes on after a reload and between the list and Gym mode.
 */

export const REST_KEY = "gritleaf.rest";

export const DEFAULT_REST_S = 90;
/** What the sheet offers, in seconds; 0 is no timer. */
export const REST_CHOICES = [0, 30, 60, 90, 120, 180, 240, 300] as const;

export interface RestState {
  /** For exercises without their own. */
  usual_s: number;
  /** By exercise id. */
  own_s: Record<string, number>;
  running?: { session: string; ends_at: number };
}

type RestStorage = Pick<Storage, "getItem" | "setItem">;

const seconds = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** What's stored; anything unreadable falls back to the defaults. */
export function readRest(storage: RestStorage | undefined): RestState {
  try {
    const raw = JSON.parse(storage?.getItem(REST_KEY) ?? "{}") as Partial<RestState> | null;
    const { usual_s, own_s, running } = raw ?? {};
    return {
      usual_s: seconds(usual_s) ? usual_s : DEFAULT_REST_S,
      own_s: Object.fromEntries(Object.entries(own_s ?? {}).filter(([, s]) => seconds(s))),
      ...(running && typeof running.session === "string" && seconds(running.ends_at)
        ? { running: { session: running.session, ends_at: running.ends_at } }
        : {}),
    };
  } catch {
    // Storage can throw (private mode, blocked cookies), or hold something else.
    return { usual_s: DEFAULT_REST_S, own_s: {} };
  }
}

export function saveRest(storage: RestStorage | undefined, state: RestState): void {
  try {
    storage?.setItem(REST_KEY, JSON.stringify(state));
  } catch {
    // Not saved; it still works for this visit.
  }
}

export const restFor = (state: RestState, exerciseId: string): number =>
  state.own_s[exerciseId] ?? state.usual_s;

/** Sets the rest for one exercise, or for all of them. */
export function withRest(
  state: RestState,
  exerciseId: string,
  value: number,
  everywhere: boolean,
): RestState {
  return everywhere
    ? { ...state, usual_s: value, own_s: {} }
    : { ...state, own_s: { ...state.own_s, [exerciseId]: value } };
}
