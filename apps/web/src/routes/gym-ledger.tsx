import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Card, CardTitle } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import type { WorkoutTemplate } from "../data/db.ts";
import { loadTraining, type TrainingData } from "../data/training.ts";
import { useCatalog, type CatalogSource } from "../data/use-catalog.ts";
import { formatDuration, type SessionSummary } from "../data/workouts.ts";
import { addDays } from "../lib/dates.ts";
import { ErrorText } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import { useToday } from "../lib/use-today.ts";
import { MuscleCard } from "./training-cards.tsx";
import { formatDate, H2, LINK } from "./workout-common.tsx";

/**
 * The Gym page on a laptop (#105, "Ledger"): templates and history as tables, beside
 * the exercise search and the muscles of the last seven days. Phones show cards.
 */

const HEAD = "px-3 py-2 text-secondary font-medium text-muted";
const CELL = "border-t border-line px-3 py-1";
const NUMBER = "tabular text-right font-head text-row font-semibold";
/** Under the name; the numbers keep their columns. */
const NAMES = "m-0 -mt-2 mb-1.5 line-clamp-1 text-secondary text-muted empty:hidden";
const NAME = cn(LINK, "inline-flex min-h-tap items-center break-words");

export function GymLedger({
  source,
  templates,
  history,
  names,
  canStart,
  onStart,
  now,
}: {
  source: CatalogSource;
  templates: WorkoutTemplate[];
  history: SessionSummary[];
  /** What's in a template or workout, in one line. */
  names: (ids: readonly string[]) => string;
  /** One workout at a time: a running one has to be finished first. */
  canStart: boolean;
  onStart: (template: WorkoutTemplate) => void;
  now?: (() => Date) | undefined;
}) {
  return (
    <div className="ledger grid grid-cols-[minmax(0,1fr)_300px] items-start gap-6">
      <div className="flex flex-col gap-6">
        <section aria-labelledby="templates-title">
          <div className="mb-2 flex items-center justify-between gap-4">
            <h2 id="templates-title" className={H2}>
              Templates
            </h2>
            <Link to="/gym/templates/new" className={NAME}>
              New template
            </Link>
          </div>
          {templates.length === 0 ? (
            <p className="m-0 border border-dashed border-line-strong p-3.5">
              No templates yet.{" "}
              <span className="text-muted">
                Save the exercises you do together, like a push day, and start them with one click.
              </span>{" "}
              <Link to="/gym/templates/ready" className={cn(LINK, "whitespace-nowrap")}>
                Ready-made templates
              </Link>
            </p>
          ) : (
            <Table label="Templates" columns={["Template", "Exercises", "Sets"]} action="Start">
              {templates.map((t) => (
                <tr key={t.id}>
                  <td className={CELL}>
                    <Link
                      to="/gym/templates/$templateId"
                      params={{ templateId: t.id }}
                      className={NAME}
                    >
                      {t.name}
                    </Link>
                    <p className={NAMES}>{names(t.exercises.map((e) => e.exercise_id))}</p>
                  </td>
                  <td className={cn(CELL, NUMBER)}>{t.exercises.length}</td>
                  <td className={cn(CELL, NUMBER)}>
                    {t.exercises.reduce((n, e) => n + e.sets, 0)}
                  </td>
                  <td className={cn(CELL, "text-right")}>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Start ${t.name}`}
                      disabled={!canStart}
                      onClick={() => onStart(t)}
                    >
                      Start
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </section>

        <section aria-labelledby="history-title">
          <h2 id="history-title" className={cn(H2, "mb-2")}>
            History
          </h2>
          {history.length === 0 ? (
            <p className="m-0 border border-dashed border-line-strong p-3.5">
              No workouts yet. <span className="text-muted">Finished ones show up here.</span>
            </p>
          ) : (
            <Table
              label="Workout history"
              columns={["Workout", "Exercises", "Sets", "Lifted", "Time"]}
            >
              {history.map((s) => (
                <tr key={s.session.id}>
                  <td className={CELL}>
                    <Link
                      to="/gym/workouts/$sessionId"
                      params={{ sessionId: s.session.id }}
                      className={cn(NAME, "whitespace-nowrap")}
                    >
                      {formatDate(s.session.started_at)}
                    </Link>
                    <p className={NAMES}>{names(s.exercise_ids)}</p>
                  </td>
                  <td className={cn(CELL, NUMBER)}>{s.exercises}</td>
                  <td className={cn(CELL, NUMBER)}>{s.sets}</td>
                  <td className={cn(CELL, NUMBER, "whitespace-nowrap")}>
                    {Math.round(s.volume_kg).toLocaleString("en-GB")}{" "}
                    <span className="font-body text-secondary font-normal text-muted">kg</span>
                  </td>
                  <td className={cn(CELL, NUMBER)}>
                    {s.duration_ms !== undefined && formatDuration(s.duration_ms)}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </section>
      </div>

      <aside className="sticky top-8 flex flex-col gap-4" aria-label="Exercises and muscles">
        <ExerciseSearch />
        <LastSevenDays source={source} now={now} />
      </aside>
    </div>
  );
}

/** The first column is text, the rest are numbers; `action` names a last column of buttons. */
function Table({
  label,
  columns,
  action,
  children,
}: {
  label: string;
  columns: string[];
  action?: string;
  children: React.ReactNode;
}) {
  return (
    <table aria-label={label} className="w-full border-collapse border border-line bg-surface">
      <thead>
        <tr>
          {columns.map((name, i) => (
            <th
              key={name}
              scope="col"
              className={cn(HEAD, i === 0 ? "text-left" : "w-24 text-right")}
            >
              {name}
            </th>
          ))}
          {action && (
            <th scope="col" className={cn(HEAD, "w-24")}>
              <span className="sr-only">{action}</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

/** Enter opens the exercise library with these words already searched. */
function ExerciseSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    void navigate({ to: "/gym/exercises", search: q ? { q } : {} });
  };
  return (
    <Card>
      <form role="search" onSubmit={submit}>
        <Label htmlFor="ledger-exercise-search">Search exercises</Label>
        <div className="flex gap-2">
          <Input
            id="ledger-exercise-search"
            type="search"
            autoComplete="off"
            className="min-w-0 flex-1"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </div>
      </form>
      <Link to="/gym/exercises" className={cn(NAME, "mt-1")}>
        Exercise library
      </Link>
    </Card>
  );
}

function LastSevenDays({
  source,
  now = () => new Date(),
}: {
  source: CatalogSource;
  now?: (() => Date) | undefined;
}) {
  const { db } = source;
  const catalog = useCatalog(source);
  const today = useToday(now);
  const [data, setData] = useState<TrainingData | "error">();
  useEffect(() => {
    let live = true;
    loadTraining(db).then(
      (d) => live && setData(d),
      (cause: unknown) => {
        console.error("Loading the last seven days failed", cause);
        if (live) setData("error");
      },
    );
    return () => {
      live = false;
    };
  }, [db]);
  const workouts = useMemo(
    () =>
      data && data !== "error"
        ? data.workouts.filter((w) => w.date >= addDays(today, -6) && w.date <= today)
        : [],
    [data, today],
  );

  if (!data) return null;
  if (data === "error") return <ErrorText>Couldn't load the last 7 days.</ErrorText>;
  if (workouts.length === 0)
    return (
      <Card>
        <CardTitle>Last 7 days</CardTitle>
        <p className="m-0 mt-2 text-muted">
          No workouts. The muscles you train show up here on a body.
        </p>
      </Card>
    );
  return (
    <MuscleCard
      title="Last 7 days"
      note="sets per muscle"
      workouts={workouts}
      custom={data.custom}
      catalog={catalog}
      narrow
    />
  );
}
