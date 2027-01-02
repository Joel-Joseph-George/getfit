import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { getDb } from "../data/db.ts";
import { READY_TEMPLATES } from "../data/ready-templates.ts";
import { createTemplates } from "../data/templates.ts";
import { useCatalog } from "../data/use-catalog.ts";
import { useSettled } from "../lib/use-settled.ts";
import { TemplateCard } from "./template-card.tsx";
import { BACK_LINK, Page, type WorkoutPageProps } from "./workout-common.tsx";
import { useExerciseNames } from "./workout-hooks.ts";

/** Templates to start from (#102); adding one makes it the user's own. */
export function ReadyTemplatesPage({
  db = getDb(),
  baseUrl,
  fetch,
}: Omit<WorkoutPageProps, "now">) {
  const templates = useMemo(() => createTemplates(db), [db]);
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const { name, ready } = useExerciseNames(db, catalog);
  const [loaded, setMine] = useState<string[]>();
  const mine = loaded ?? [];
  const settled = useSettled(ready && loaded !== undefined);
  useEffect(() => {
    let live = true;
    templates.list().then(
      (all) => live && setMine(all.map((t) => t.name)),
      // They can still be added; only "In your templates" is missing.
      (cause: unknown) => console.error("Loading your templates failed", cause),
    );
    return () => {
      live = false;
    };
  }, [templates]);

  return (
    <Page title="Ready-made templates">
      <p className="m-0 mb-4">
        <Link to="/gym" className={BACK_LINK}>
          Gym
        </Link>
      </p>
      <p className="m-0 mb-4 max-w-2xl">
        Common routines to start from. Begin with light weights, and change the exercises, sets and
        reps to suit you.
      </p>
      {settled && (
        <div className="grid max-w-2xl gap-3 lg:max-w-none lg:grid-cols-2 lg:gap-4">
          {READY_TEMPLATES.map(({ name: title, about, exercises }) => (
            <TemplateCard
              key={title}
              title={title}
              oneOfMany
              about={about}
              exercises={exercises.map((e) => ({
                ...e,
                key: e.exercise_id,
                name: name(e.exercise_id),
              }))}
              added={mine.includes(title)}
              onAdd={async () => {
                await templates.save({ name: title, exercises });
                setMine((all = []) => [...all, title]);
              }}
            />
          ))}
        </div>
      )}
    </Page>
  );
}
