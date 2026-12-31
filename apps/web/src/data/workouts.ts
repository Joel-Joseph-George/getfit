import type { GritleafDB, SetType, WorkoutSession, WorkoutSet, WorkoutTemplate } from "./db.ts";
import { createRepo, type RepoOptions } from "./repo.ts";

/**
 * Workout logging (#25): sessions, the exercises in them and their sets.
 * Rules follow docs/design/README.md "Gym rules": warm-ups (W) are shown grey and
 * don't count toward volume or set totals; rows are prefilled from last time.
 */

export const SET_TYPES: readonly SetType[] = ["working", "W", "F", "R", "A"];
export const SET_TYPE_NAMES: Record<SetType, string> = {
  working: "Working set",
  W: "Warm-up",
  F: "Failure",
  R: "Rest-pause",
  A: "AMRAP",
};

export function setTypeOf(set: Pick<WorkoutSet, "set_type" | "is_warmup">): SetType {
  return set.set_type ?? (set.is_warmup ? "W" : "working");
}

/** Badges for one exercise's sets: working sets count 1, 2, 3…; the rest show their letter. */
export function badges(sets: readonly Pick<WorkoutSet, "set_type" | "is_warmup">[]): string[] {
  let n = 0;
  return sets.map((s) => {
    const type = setTypeOf(s);
    return type === "working" ? String(++n) : type;
  });
}

/** kg as typed: 60, 62.5 (no trailing zeros). */
export function formatKg(kg: number): string {
  return String(Math.round(kg * 100) / 100);
}

/** "60 × 8" */
export function formatSet(set: Pick<WorkoutSet, "weight_kg" | "reps">): string {
  return `${formatKg(set.weight_kg)} × ${set.reps}`;
}

/** Sum of kg × reps, warm-ups left out. */
export function volumeKg(sets: readonly WorkoutSet[]): number {
  return sets.filter((s) => setTypeOf(s) !== "W").reduce((sum, s) => sum + s.weight_kg * s.reps, 0);
}

/** Sets that count (everything but warm-ups). */
export function countedSets(sets: readonly WorkoutSet[]): number {
  return sets.filter((s) => setTypeOf(s) !== "W").length;
}

/** "0:42", "38:12", "1:02:05". Negative input reads as 0. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Planned sets and reps for one exercise, from a template (#27). */
export type Target = Pick<WorkoutTemplate["exercises"][number], "sets" | "reps">;

export interface SetDraft {
  weight_kg: number;
  /** Undefined when there's nothing to prefill from. */
  reps?: number;
  set_type: SetType;
}

/**
 * The next row for an exercise, prefilled so it's one tap: the matching set
 * from last time, else the last set logged now, else last time's last set, else
 * the template's target reps.
 */
export function draftFor(
  current: readonly WorkoutSet[],
  previous: readonly WorkoutSet[],
  targetReps?: number,
): SetDraft {
  const match = previous[current.length];
  if (match) return { weight_kg: match.weight_kg, reps: match.reps, set_type: setTypeOf(match) };
  const last = current.at(-1) ?? previous.at(-1);
  if (last) return { weight_kg: last.weight_kg, reps: last.reps, set_type: "working" };
  return {
    weight_kg: 0,
    ...(targetReps !== undefined ? { reps: targetReps } : {}),
    set_type: "working",
  };
}

/** A session's exercises in order; sets of one that isn't listed still count. */
export const exerciseIds = (
  session: Pick<WorkoutSession, "exercise_ids">,
  sets: readonly Pick<WorkoutSet, "exercise_id">[],
): string[] => [...new Set([...(session.exercise_ids ?? []), ...sets.map((s) => s.exercise_id)])];

export interface SessionSummary {
  session: WorkoutSession;
  exercise_ids: string[];
  exercises: number;
  sets: number;
  volume_kg: number;
  /** Undefined while the session is still going. */
  duration_ms?: number;
}

export function summarize(session: WorkoutSession, sets: readonly WorkoutSet[]): SessionSummary {
  const exercise_ids = exerciseIds(session, sets);
  return {
    session,
    exercise_ids,
    exercises: exercise_ids.length,
    sets: countedSets(sets),
    volume_kg: volumeKg(sets),
    ...(session.ended_at
      ? { duration_ms: Date.parse(session.ended_at) - Date.parse(session.started_at) }
      : {}),
  };
}

/** Changes to a logged set; `rpe: undefined` clears the RPE. */
export interface SetChanges {
  weight_kg?: number;
  reps?: number;
  set_type?: SetType;
  rpe?: number | undefined;
}

export interface LogSetInput {
  exercise_id: string;
  weight_kg: number;
  reps: number;
  set_type: SetType;
  rpe?: number;
}

const byOrder = (a: WorkoutSet, b: WorkoutSet) => a.order - b.order;
const newestFirst = (a: WorkoutSession, b: WorkoutSession) =>
  b.started_at.localeCompare(a.started_at);

/** Session and set operations; every write goes through the repo (and so the outbox). */
export function createWorkouts(db: GritleafDB, options: RepoOptions = {}) {
  const sessions = createRepo(db, "workout_session", options);
  const sets = createRepo(db, "workout_set", options);
  const templates = createRepo(db, "workout_template", options);
  const now = options.now ?? (() => new Date());

  async function setsOf(sessionId: string): Promise<WorkoutSet[]> {
    const rows = await db.workout_set.where("session_id").equals(sessionId).toArray();
    return rows.filter((s) => !s.deleted).sort(byOrder);
  }

  async function allSessions(): Promise<WorkoutSession[]> {
    return (await sessions.list()).sort(newestFirst);
  }

  async function active(): Promise<WorkoutSession | undefined> {
    return (await allSessions()).find((s) => !s.ended_at);
  }

  return {
    get: (id: string) => sessions.get(id),
    setsOf,

    /** The session in progress (newest unfinished), if any. */
    active,

    /**
     * Starts a session, with a template's or an earlier session's exercises if given, or
     * returns the one already going. One transaction, so a double tap can't start two.
     */
    start(from?: {
      /** The template, for its targets. */
      id?: string | undefined;
      exercises: readonly { exercise_id: string }[];
    }): Promise<WorkoutSession> {
      return db.transaction("rw", db.workout_session, db.outbox, async () => {
        const going = await active();
        if (going) return going;
        return sessions.add({
          started_at: now().toISOString(),
          exercise_ids: from?.exercises.map((e) => e.exercise_id) ?? [],
          ...(from?.id ? { template_id: from.id } : {}),
        });
      });
    },

    /** Targets by exercise id, from the session's template (none if it was deleted). */
    async targets(session: Pick<WorkoutSession, "template_id">): Promise<Record<string, Target>> {
      const template = session.template_id ? await templates.get(session.template_id) : undefined;
      return Object.fromEntries(
        (template?.exercises ?? []).map(({ exercise_id, sets, reps }) => [
          exercise_id,
          { sets, reps },
        ]),
      );
    },

    async addExercise(sessionId: string, exerciseId: string): Promise<WorkoutSession> {
      const session = await sessions.get(sessionId);
      const ids = session?.exercise_ids ?? [];
      if (ids.includes(exerciseId) && session) return session;
      return sessions.update(sessionId, { exercise_ids: [...ids, exerciseId] });
    },

    /** Moves an exercise one place up (-1) or down (1); at the end of the list it stays. */
    async moveExercise(sessionId: string, exerciseId: string, by: -1 | 1): Promise<void> {
      await db.transaction("rw", db.workout_session, db.workout_set, db.outbox, async () => {
        const session = await sessions.get(sessionId);
        if (!session) return;
        const ids = exerciseIds(session, await setsOf(sessionId));
        const from = ids.indexOf(exerciseId);
        const other = ids[from + by];
        if (from === -1 || other === undefined) return;
        ids[from + by] = exerciseId;
        ids[from] = other;
        await sessions.update(sessionId, { exercise_ids: ids });
      });
    },

    /** Puts another exercise in the place of one without sets; nothing if it's in there already. */
    async swapExercise(sessionId: string, from: string, to: string): Promise<void> {
      await db.transaction("rw", db.workout_session, db.outbox, async () => {
        const ids = (await sessions.get(sessionId))?.exercise_ids ?? [];
        if (!ids.includes(from) || ids.includes(to)) return;
        await sessions.update(sessionId, {
          exercise_ids: ids.map((id) => (id === from ? to : id)),
        });
      });
    },

    /** Takes an exercise out of the session, with its sets. */
    async removeExercise(sessionId: string, exerciseId: string): Promise<void> {
      await db.transaction("rw", db.workout_session, db.workout_set, db.outbox, async () => {
        for (const s of await setsOf(sessionId))
          if (s.exercise_id === exerciseId) await sets.remove(s.id);
        const session = await sessions.get(sessionId);
        await sessions.update(sessionId, {
          exercise_ids: (session?.exercise_ids ?? []).filter((id) => id !== exerciseId),
        });
      });
    },

    async logSet(sessionId: string, input: LogSetInput): Promise<WorkoutSet> {
      const existing = await setsOf(sessionId);
      const order = (existing.at(-1)?.order ?? -1) + 1;
      return sets.add({
        session_id: sessionId,
        exercise_id: input.exercise_id,
        order,
        weight_kg: input.weight_kg,
        reps: input.reps,
        set_type: input.set_type,
        is_warmup: input.set_type === "W",
        ...(input.rpe !== undefined ? { rpe: input.rpe } : {}),
      });
    },

    /** Changes a set; `rpe: undefined` clears it. Keeps `is_warmup` in step with the type. */
    async updateSet(id: string, changes: SetChanges): Promise<WorkoutSet> {
      // `rpe: undefined` stays in the merge so it clears the old value (the repo
      // types forbid an explicit undefined, hence the cast).
      return sets.update(id, {
        ...changes,
        ...(changes.set_type ? { is_warmup: changes.set_type === "W" } : {}),
      } as Partial<WorkoutSet>);
    },

    deleteSet: (id: string) => sets.remove(id),

    setNotes: (id: string, notes: string) => sessions.update(id, { notes }),

    finish: (id: string) => sessions.update(id, { ended_at: now().toISOString() }),

    /** Corrects when a finished session was. */
    setTimes: (id: string, start: Date, minutes: number) =>
      sessions.update(id, {
        started_at: start.toISOString(),
        ended_at: new Date(start.getTime() + minutes * 60_000).toISOString(),
      }),

    /** Deletes a session and its sets, all or nothing. */
    async discard(id: string): Promise<void> {
      await db.transaction("rw", db.workout_session, db.workout_set, db.outbox, async () => {
        for (const s of await setsOf(id)) await sets.remove(s.id);
        await sessions.remove(id);
      });
    },

    /**
     * An exercise's sets from the last finished session before `sessionId`
     * that has any, for the PREVIOUS column and prefilling.
     */
    async previous(exerciseId: string, sessionId: string): Promise<WorkoutSet[]> {
      const all = await allSessions();
      const start = all.find((s) => s.id === sessionId)?.started_at;
      for (const session of all) {
        if (session.id === sessionId || !session.ended_at) continue;
        if (start && session.started_at > start) continue;
        const found = (await setsOf(session.id)).filter((s) => s.exercise_id === exerciseId);
        if (found.length > 0) return found;
      }
      return [];
    },

    /** Exercises from past workouts, the latest first. */
    async recentExercises(): Promise<string[]> {
      const ids = (await allSessions()).flatMap((s) => s.exercise_ids ?? []);
      return [...new Set(ids)].slice(0, 8);
    },

    /** Finished sessions, newest first. */
    async history(): Promise<SessionSummary[]> {
      const done = (await allSessions()).filter((s) => s.ended_at);
      return Promise.all(done.map(async (s) => summarize(s, await setsOf(s.id))));
    },
  };
}

export type Workouts = ReturnType<typeof createWorkouts>;
