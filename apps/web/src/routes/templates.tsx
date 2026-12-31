import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { getDb, type GritleafDB, type WorkoutTemplate } from "../data/db.ts";
import {
  createTemplates,
  DEFAULT_TARGET,
  MAX_NAME,
  templateProblem,
  type Templates,
} from "../data/templates.ts";
import { SHARED_PATH, templateLink } from "../data/share-template.ts";
import { useCatalog } from "../data/use-catalog.ts";
import { createWorkouts } from "../data/workouts.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { AddExerciseSheet } from "./exercise-picker.tsx";
import { BACK_LINK, H2, Page, type WorkoutPageProps } from "./workout-common.tsx";
import { useExerciseNames, type Loaded } from "./workout-hooks.ts";

/** Create and edit a workout template (#27). Starting one happens on the Gym home. */

const TEXT_LINK = "inline-flex min-h-tap items-center text-text underline underline-offset-4";

type EditorProps = Omit<WorkoutPageProps, "now"> & { templateId?: string };

export function TemplateEditorPage(props: EditorProps) {
  const { templateId } = props;
  const db = props.db ?? getDb();
  const templates = useMemo(() => createTemplates(db), [db]);
  const [data, setData] = useState<Loaded<WorkoutTemplate>>(
    templateId ? { status: "loading" } : { status: "done" },
  );
  useEffect(() => {
    if (!templateId) return;
    let live = true;
    templates.get(templateId).then(
      (row) => live && setData({ status: "done", ...(row ? { value: row } : {}) }),
      (cause: unknown) => {
        console.error("Loading the template failed", cause);
        if (live) setData({ status: "error" });
      },
    );
    return () => {
      live = false;
    };
  }, [templates, templateId]);

  const template = data.status === "done" ? data.value : undefined;
  return (
    <Page title={templateId ? "Edit template" : "New template"}>
      <p className="m-0 mb-4">
        <Link to="/gym" className={BACK_LINK}>
          Gym
        </Link>
      </p>
      {data.status === "loading" ? (
        <p className="m-0" role="status">
          Loading template…
        </p>
      ) : data.status === "error" ? (
        <ErrorText>Couldn't load that template. Reload to try again.</ErrorText>
      ) : templateId && !template ? (
        <p className="m-0">That template isn't on this device.</p>
      ) : (
        <TemplateForm
          key={template?.id ?? "new"}
          {...props}
          db={db}
          templates={templates}
          template={template}
        />
      )}
    </Page>
  );
}

/** One exercise while it's being edited: numbers as typed. */
interface DraftExercise {
  exercise_id: string;
  sets: string;
  reps: string;
}

/** An empty box is 0, which `templateProblem` refuses. */
const toExercises = (rows: readonly DraftExercise[]) =>
  rows.map((r) => ({ exercise_id: r.exercise_id, sets: Number(r.sets), reps: Number(r.reps) }));

function TemplateForm({
  db,
  templates,
  template,
  baseUrl,
  fetch,
}: EditorProps & {
  db: GritleafDB;
  templates: Templates;
  template: WorkoutTemplate | undefined;
}) {
  const navigate = useNavigate();
  const workouts = useMemo(() => createWorkouts(db), [db]);
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const { name: exerciseName, custom } = useExerciseNames(db, catalog);
  const { run, error, setError, busy } = useAction();
  const [name, setName] = useState(template?.name ?? "");
  const [rows, setRows] = useState<DraftExercise[]>(
    () =>
      template?.exercises.map((e) => ({
        exercise_id: e.exercise_id,
        sets: String(e.sets),
        reps: String(e.reps),
      })) ?? [],
  );
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const change = (id: string, fields: Partial<DraftExercise>) =>
    setRows((all) => all.map((r) => (r.exercise_id === id ? { ...r, ...fields } : r)));

  /** Swaps the exercise at `i` with the one below it. */
  const swapDown = (i: number) =>
    setRows((all) => [...all.slice(0, i), all[i + 1]!, all[i]!, ...all.slice(i + 2)]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const input = { name, exercises: toExercises(rows) };
    const problem = templateProblem(input);
    if (problem) return setError(problem);
    void run(async () => {
      await templates.save(input, template?.id);
      await navigate({ to: "/gym" });
    }, "The template wasn't saved. Try again.");
  }

  /** Shares what's on the screen, saved or not. */
  function share() {
    setCopied(false);
    const input = { name, exercises: toExercises(rows) };
    const problem = templateProblem(input);
    if (problem) return setError(problem);
    void run(async () => {
      const url = templateLink(input, custom);
      if (!navigator.share) {
        await navigator.clipboard.writeText(url);
        return setCopied(true);
      }
      await navigator.share({ title: name.trim(), url }).catch((cause: unknown) => {
        // Closing the phone's share sheet isn't a failure.
        if (!(cause instanceof DOMException && cause.name === "AbortError")) throw cause;
      });
    }, "The template wasn't shared. Try again, or remove any exercise you deleted.");
  }

  return (
    <form className="flex max-w-2xl flex-col gap-4.5" onSubmit={submit} noValidate>
      {!template && (
        <p className="m-0 flex flex-wrap gap-x-5">
          <Link to="/gym/templates/ready" className={TEXT_LINK}>
            Use a ready-made one
          </Link>
          <Link to={SHARED_PATH} className={TEXT_LINK}>
            Add one from a friend
          </Link>
        </p>
      )}
      <div>
        <Label htmlFor="template-name">Name</Label>
        <Input
          id="template-name"
          value={name}
          maxLength={MAX_NAME}
          placeholder="Push day"
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div>
        <h2 className={H2}>Exercises</h2>
        {rows.length === 0 && <p className="m-0 mt-2 text-muted">No exercises yet.</p>}
        <ol className="m-0 flex list-none flex-col p-0" aria-label="Template exercises">
          {rows.map((r, i) => {
            const label = exerciseName(r.exercise_id);
            return (
              <li key={r.exercise_id} className="flex flex-col gap-2 border-b border-line py-3">
                <span className="text-row font-semibold break-words">{label}</span>
                <div className="flex items-end gap-2">
                  {(["sets", "reps"] as const).map((field) => (
                    <div key={field} className="w-16">
                      <Label htmlFor={`${field}-${r.exercise_id}`} className="capitalize">
                        {field} <span className="sr-only">for {label}</span>
                      </Label>
                      <Input
                        id={`${field}-${r.exercise_id}`}
                        inputMode="numeric"
                        className="px-2 text-center tabular"
                        value={r[field]}
                        onChange={(e) => change(r.exercise_id, { [field]: e.target.value })}
                      />
                    </div>
                  ))}
                  <div className="ml-auto flex">
                    <Button
                      variant="tertiary"
                      size="icon"
                      className="no-underline"
                      aria-label={`Move ${label} up`}
                      disabled={i === 0}
                      onClick={() => swapDown(i - 1)}
                      type="button"
                    >
                      ↑
                    </Button>
                    <Button
                      variant="tertiary"
                      size="icon"
                      className="no-underline"
                      aria-label={`Move ${label} down`}
                      disabled={i === rows.length - 1}
                      onClick={() => swapDown(i)}
                      type="button"
                    >
                      ↓
                    </Button>
                    <Button
                      variant="tertiary"
                      size="icon"
                      className="no-underline"
                      aria-label={`Remove ${label}`}
                      onClick={() =>
                        setRows((all) => all.filter((x) => x.exercise_id !== r.exercise_id))
                      }
                      type="button"
                    >
                      ✕
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div>
        <Button type="button" variant="secondary" onClick={() => setAdding(true)}>
          + Exercise
        </Button>
      </div>
      <AddExerciseSheet
        open={adding}
        onOpenChange={setAdding}
        recent={workouts.recentExercises}
        state={catalog}
        custom={custom}
        onPick={(id) => {
          setAdding(false);
          setRows((all) =>
            all.some((r) => r.exercise_id === id)
              ? all
              : [
                  ...all,
                  {
                    exercise_id: id,
                    sets: String(DEFAULT_TARGET.sets),
                    reps: String(DEFAULT_TARGET.reps),
                  },
                ],
          );
        }}
      />

      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          Save template
        </Button>
        {template && (
          <Button type="button" variant="secondary" onClick={share} disabled={busy}>
            Share
          </Button>
        )}
        {template && (
          <Button type="button" variant="secondary" onClick={() => setDeleting(true)}>
            Delete template
          </Button>
        )}
      </div>
      <p role="status" className="m-0 empty:hidden">
        {copied && "Link copied. Send it to your friend."}
      </p>
      {template && (
        <Sheet open={deleting} onOpenChange={setDeleting}>
          <SheetContent
            title="Delete template?"
            description={`"${template.name}" goes away. Workouts you did with it stay.`}
            footer={
              <>
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setDeleting(false)}
                >
                  Keep
                </Button>
                <Button
                  type="button"
                  className="flex-1"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await templates.remove(template.id);
                      await navigate({ to: "/gym" });
                    }, "The template wasn't deleted. Try again.").then(() => setDeleting(false))
                  }
                >
                  Delete
                </Button>
              </>
            }
          />
        </Sheet>
      )}
    </form>
  );
}

/** Route wrapper: reads the id from the URL. */
export function TemplateRoute() {
  const { templateId = "" } = useParams({ strict: false });
  return <TemplateEditorPage key={templateId} templateId={templateId} />;
}
