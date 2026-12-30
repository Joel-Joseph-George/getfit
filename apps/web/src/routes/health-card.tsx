import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { LineChart } from "../components/ui/line-chart.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { movingAverage, type Point } from "../data/body.ts";
import { HEALTH_KINDS, type HealthData, type HealthKind } from "../data/health.ts";
import { shortDate } from "../lib/dates.ts";

/** Progress › Apple Health (#44): steps, energy, exercise and resting heart rate by day. */

const whole = (n: number) => Math.round(n).toLocaleString("en-GB");

export function HealthCard({
  data,
  from,
  today,
}: {
  data: HealthData;
  from: string;
  today: string;
}) {
  const [chosen, setChosen] = useState<HealthKind>();
  const kinds = HEALTH_KINDS.filter(({ kind }) => data[kind].length > 0);
  const shown = kinds.find(({ kind }) => kind === chosen) ?? kinds[0];
  const all = shown && data[shown.kind];
  const { points, trend } = useMemo(() => {
    const inRange = (list: readonly Point[]) =>
      list.filter((p) => p.date >= from && p.date <= today);
    const points = inRange(all ?? []);
    // Averaged before cutting to the range, so its first days use the days before them.
    const trend = movingAverage((all ?? []).filter((p) => p.date < today));
    // Today isn't over, so it would pull the average down: the line goes on level.
    const now = points.at(-1);
    if (now?.date === today) trend.push({ date: today, value: trend.at(-1)?.value ?? now.value });
    return { points, trend: inRange(trend) };
  }, [all, from, today]);
  // Nothing has come yet, as for everyone without the shortcut.
  if (!shown || !all) return null;

  const latest = all.at(-1)!;
  const withUnit = (n: number) => `${whole(n)} ${shown.unit}`;
  const date = (d: string) => (d === today ? "Today" : shortDate(d, today));
  const fullDays = points.filter((p) => p.date < today);
  const average = fullDays.reduce((sum, p) => sum + p.value, 0) / fullDays.length;

  return (
    <Card role="group" aria-label="Apple Health">
      <CardHeader>
        <CardTitle>Apple Health</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {kinds.length > 1 && (
          <Segmented
            aria-label="Health number"
            value={shown.kind}
            onValueChange={(v) => v && setChosen(v as HealthKind)}
          >
            {kinds.map(({ kind, label }) => (
              <SegmentedItem key={kind} value={kind}>
                {label}
              </SegmentedItem>
            ))}
          </Segmented>
        )}
        <p className="m-0">
          <strong className="tabular font-head text-hero">{whole(latest.value)}</strong>{" "}
          <span className="text-muted">{shown.unit}</span>
          <span className="block text-secondary text-muted">
            {date(latest.date)}
            {fullDays.length > 1 && ` · ${withUnit(average)} on an average day`}
          </span>
        </p>
        {points.length > 0 ? (
          <LineChart
            points={points}
            trend={trend}
            trendLabel="7-day average"
            valueLabel="Each day"
            from={from}
            to={today}
            label={`${shown.label} chart`}
            format={withUnit}
            formatDate={date}
          />
        ) : (
          <p className="m-0 text-muted">Nothing came in this time. Try a longer one.</p>
        )}
      </CardContent>
    </Card>
  );
}
