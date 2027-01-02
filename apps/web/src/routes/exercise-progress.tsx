import { useEffect, useMemo, useState } from "react";
import { LineChart } from "../components/ui/line-chart.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import type { GritleafDB } from "../data/db.ts";
import {
  bestSet,
  bestSetText,
  chartPoints,
  EXERCISE_CHARTS,
  exerciseDays,
  loadTraining,
  type ExerciseChart,
  type ExerciseDay,
} from "../data/training.ts";
import { shortDate } from "../lib/dates.ts";
import { ErrorText } from "../lib/use-action.tsx";
import { useToday } from "../lib/use-today.ts";
import { H2, plural } from "./workout-common.tsx";

/** How many of the latest days are listed under the chart. */
const LISTED = 10;

const whole = (n: number) => Math.round(n).toLocaleString("en-GB");

/** One exercise over time (#32), on its page. Shows nothing until it's been done once. */
export function ExerciseProgress({
  db,
  exerciseId,
  onLoaded,
  now = () => new Date(),
}: {
  db: GritleafDB;
  exerciseId: string;
  /** Called once it's known whether there is anything to show. */
  onLoaded?: () => void;
  now?: () => Date;
}) {
  const today = useToday(now);
  const [days, setDays] = useState<ExerciseDay[] | "error">([]);
  const [picked, setPicked] = useState<ExerciseChart>();
  useEffect(() => {
    let live = true;
    loadTraining(db, exerciseId)
      .then(
        ({ workouts }) => live && setDays(exerciseDays(workouts, exerciseId)),
        (cause: unknown) => {
          console.error("Loading exercise progress failed", cause);
          if (live) setDays("error");
        },
      )
      .then(() => live && onLoaded?.());
    return () => {
      live = false;
    };
  }, [db, exerciseId, onLoaded]);

  const charts = useMemo(
    () =>
      days === "error"
        ? []
        : EXERCISE_CHARTS.map((c) => ({ ...c, points: chartPoints(days, c.value) })).filter(
            (c) => c.points.length > 0,
          ),
    [days],
  );
  if (days === "error")
    return <ErrorText>Couldn't load your progress. Reload to try again.</ErrorText>;
  if (days.length === 0) return null;

  const chart = charts.find((c) => c.value === picked) ?? charts[0];
  const best = bestSet(days.map((d) => d.best))!;
  const estimate = Math.max(0, ...days.map((d) => d.one_rm ?? 0));
  const date = (d: string) => shortDate(d, today);
  return (
    <section aria-labelledby="exercise-progress" className="flex flex-col gap-3">
      <h2 id="exercise-progress" className={H2}>
        Your progress
      </h2>
      <dl className="m-0 flex flex-wrap gap-x-8 gap-y-2">
        <div className="flex flex-col-reverse">
          <dt className="text-secondary text-muted">Best set</dt>
          <dd className="tabular m-0 font-head text-title font-bold">{bestSetText(best)}</dd>
        </div>
        {estimate > 0 && (
          <div className="flex flex-col-reverse">
            <dt className="text-secondary text-muted">Estimated 1-rep max</dt>
            <dd className="tabular m-0 font-head text-title font-bold">{whole(estimate)} kg</dd>
          </div>
        )}
      </dl>
      {charts.length > 1 && (
        <Segmented
          aria-label="Chart"
          value={chart!.value}
          onValueChange={(v) => v && setPicked(v as ExerciseChart)}
        >
          {charts.map((c) => (
            <SegmentedItem key={c.value} value={c.value}>
              {c.label}
            </SegmentedItem>
          ))}
        </Segmented>
      )}
      {chart && (
        <LineChart
          key={chart.value}
          points={chart.points}
          from={chart.points[0]!.date}
          to={today}
          label={`${chart.label} chart`}
          format={(n) => `${whole(n)} ${chart.unit}`}
          formatDate={date}
        />
      )}
      <ul className="m-0 flex list-none flex-col p-0" aria-label="Latest days">
        {days
          .slice(-LISTED)
          .reverse()
          .map((d) => (
            <li key={d.date} className="flex justify-between gap-3 border-b border-line py-2">
              <span>
                {date(d.date)}{" "}
                <span className="text-secondary text-muted">
                  {[
                    plural(d.sets, "set"),
                    ...(d.volume_kg > 0 ? [`${whole(d.volume_kg)} kg`] : []),
                  ].join(" · ")}
                </span>
              </span>{" "}
              <strong className="tabular font-head text-row">{bestSetText(d.best)}</strong>
            </li>
          ))}
      </ul>
    </section>
  );
}
