import type { ExerciseNote, GritleafDB } from "./db.ts";
import { createRepo, type RepoOptions } from "./repo.ts";

/** Notes that stay with an exercise (#102), like "seat on 4": shown each time it's done. */

/** They're read between sets, so they stay short. */
export const MAX_NOTE = 200;

/** Two devices can each have made one before they synced: the last one changed counts. */
const latestFirst = (a: ExerciseNote, b: ExerciseNote) => b.updated_at.localeCompare(a.updated_at);

export function createExerciseNotes(db: GritleafDB, options: RepoOptions = {}) {
  const repo = createRepo(db, "exercise_note", options);
  return {
    /** Every note, by exercise id. */
    async all(): Promise<Record<string, string>> {
      const notes: Record<string, string> = {};
      for (const row of (await repo.list()).sort(latestFirst)) notes[row.exercise_id] ??= row.note;
      return notes;
    },

    /** Sets an exercise's note; an empty one removes it. */
    save(exerciseId: string, text: string): Promise<void> {
      const note = text.trim().slice(0, MAX_NOTE);
      return db.transaction("rw", db.exercise_note, db.outbox, async () => {
        const [latest, ...others] = (await repo.list())
          .filter((row) => row.exercise_id === exerciseId)
          .sort(latestFirst);
        for (const row of others) await repo.remove(row.id);
        if (!latest) {
          if (note) await repo.add({ exercise_id: exerciseId, note });
        } else if (!note) await repo.remove(latest.id);
        else if (note !== latest.note) await repo.update(latest.id, { note });
      });
    },
  };
}
