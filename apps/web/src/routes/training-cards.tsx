import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { MuscleMap } from "@getfit/muscle-map";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import type { CatalogState } from "../data/catalog-loader.ts";
import {
  bestSetText,
  muscleSets,
  trainingSummary,
  type ExerciseSummary,
  type Trained,
  type TrainingData,
} from "../data/training.ts";
import { useCatalog, type CatalogSource } from "../data/use-catalog.ts";
import { formatKg } from "../data/workouts.ts";
import { cn } from "../lib/utils.ts";
import { LINK, plural } from "./workout-common.tsx";

/** Progress › training (#32): workouts a week, sets per muscle with a heat map, best sets. */

/** Sets come in halves and weeks don't divide evenly, so one decimal: "10.5". */
const oneDecimal = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
const round1 = (n: number) => Math.round(n * 10) / 10;

export function TrainingCards({
  data,
  source,
  from,
  to,
}: {
  data: TrainingData;
  source: CatalogSource;
  from: string;
  to: string;
}) {
  const catalog = useCatalog(source);
  const summary = useMemo(() => trainingSummary(data.workouts, from, to), [data, from, to]);
  const { workouts, weeks, exercises } = summary;

  if (workouts === 0)
    return (
      <Card role="group" aria-label="Training" className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Training</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="m-0 text-muted">
            {data.workouts.length > 0 ? (
              "No workouts in this time. Try a longer one."
            ) : (
              <>
                Finish a workout in{" "}
                <Link to="/gym" className={LINK}>
                  Gym
                </Link>{" "}
                to see your sets per muscle and best sets here.
              </>
            )}
          </p>
        </CardContent>
      </Card>
    );

  return (
    <>
      <Card role="group" aria-label="Training" className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Training</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="m-0 grid grid-cols-3 gap-3">
            <Figure name="Workouts" value={String(workouts)} />
            <Figure name="A week" value={oneDecimal(workouts / weeks)} />
            <Figure name="Exercises" value={String(exercises.length)} />
          </dl>
        </CardContent>
      </Card>
      <MuscleCard
        title="Sets per muscle"
        note={weeks > 1 ? "average week" : "last 7 days"}
        workouts={summary.inRange}
        weeks={weeks}
        custom={data.custom}
        catalog={catalog}
        showMissed
      />
      <Card role="group" aria-label="Best sets">
        <CardHeader>
          <CardTitle>Best sets</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Best sets">
            {exercises.map((e) => (
              <ExerciseRow key={e.id} exercise={e} data={data} catalog={catalog} />
            ))}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}

function Figure({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-secondary text-muted">{name}</dt>
      <dd className="tabular m-0 font-head text-title font-bold">{value}</dd>
    </div>
  );
}

/** Sets by muscle, drawn on a body and as a list. Also under a finished workout. */
export function MuscleCard({
  title,
  note,
  workouts,
  weeks = 1,
  custom,
  catalog,
  showMissed = false,
  narrow = false,
}: {
  title: string;
  note?: string;
  workouts: Trained[];
  /** Shows an average week when there are more. */
  weeks?: number;
  custom: TrainingData["custom"];
  catalog: CatalogState;
  showMissed?: boolean;
  /** For a side panel: the list goes under the body. */
  narrow?: boolean;
}) {
  const muscles = useMemo(() => {
    if (catalog.status !== "ready") return undefined;
    const { library } = catalog;
    const { perWeek, unknown } = muscleSets(
      workouts,
      weeks,
      (id) => library.get(id) ?? custom.find((e) => e.id === id),
    );
    const names = library.muscleNames();
    return {
      names,
      unknown,
      heat: Object.fromEntries(Object.entries(perWeek).map(([id, n]) => [id, round1(n)])),
      worked: Object.entries(perWeek)
        .map(([id, n]) => ({ id, name: names[id] ?? id, sets: n }))
        .sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name)),
      missed: library.muscles().filter((m) => !perWeek[m.id]),
    };
  }, [catalog, custom, workouts, weeks]);

  return (
    <Card role="group" aria-label={title}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {note && <span className="text-secondary text-muted">{note}</span>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!muscles ? (
          <p className="m-0 text-muted" role="status">
            {catalog.status === "error"
              ? "The exercise library isn't on this device yet. Go online once to see your muscles."
              : "Loading muscles…"}
          </p>
        ) : (
          <>
            <div className={cn("flex gap-4", narrow ? "flex-col" : "items-start")}>
              {/* Each drawing needs its own width: Safari doesn't take it from the grid. */}
              <div
                className={cn(
                  "grid shrink-0 grid-cols-2 gap-1",
                  narrow ? "w-full" : "w-42 md:w-72 lg:w-42 xl:w-72",
                )}
              >
                <MuscleMap
                  view="front"
                  className="h-auto w-full min-w-0"
                  names={muscles.names}
                  heat={muscles.heat}
                />
                <MuscleMap
                  view="back"
                  className="h-auto w-full min-w-0"
                  names={muscles.names}
                  heat={muscles.heat}
                />
              </div>
              <ul className="m-0 min-w-0 flex-1 list-none p-0" aria-label="Sets by muscle">
                {muscles.worked.map((m) => (
                  <li key={m.id} className="flex justify-between gap-3 border-b border-line py-1.5">
                    <span>{m.name}</span>{" "}
                    <strong className="tabular font-head text-row">{oneDecimal(m.sets)}</strong>
                  </li>
                ))}
              </ul>
            </div>
            {showMissed && muscles.missed.length > 0 && (
              <p className="m-0" data-testid="missed-muscles">
                <strong>Not trained:</strong> {muscles.missed.map((m) => m.name).join(", ")}
              </p>
            )}
            <p className="m-0 text-secondary text-muted">
              The more a muscle stands out, the more sets it got. Helper muscles count ½, warm-ups
              don't count.
              {muscles.unknown > 0 &&
                ` ${plural(muscles.unknown, "set")} left out: the exercise isn't in the library.`}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ExerciseRow({
  exercise: { id, best, first },
  data,
  catalog,
}: {
  exercise: ExerciseSummary;
  data: TrainingData;
  catalog: CatalogState;
}) {
  const own = data.custom.find((e) => e.id === id);
  const known = own ?? (catalog.status === "ready" ? catalog.library.get(id) : undefined);
  const name = known?.name ?? (catalog.status === "ready" ? "Unknown exercise" : id);
  return (
    <li className="flex min-h-tap items-center justify-between gap-3 border-b border-line py-1">
      {known && !own?.deleted ? (
        <Link
          to="/gym/exercises/$exerciseId"
          params={{ exerciseId: id }}
          className={cn(LINK, "inline-flex min-h-tap min-w-0 items-center break-words")}
        >
          {name}
        </Link>
      ) : (
        <span className="min-w-0 break-words">{name}</span>
      )}{" "}
      <span className="shrink-0 text-right">
        {first && (
          <span className="tabular text-secondary text-muted">
            {/* Same weight, more reps: the reps are what changed. */}
            {first.weight_kg === best.weight_kg
              ? `× ${first.reps}`
              : formatKg(first.weight_kg)}{" "}
            <span aria-hidden>→</span>
            <span className="sr-only">to</span>{" "}
          </span>
        )}
        <strong className="tabular font-head text-row">{bestSetText(best)}</strong>
      </span>
    </li>
  );
}
