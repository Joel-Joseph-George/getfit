import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { LineChart } from "../components/ui/line-chart.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { movingAverage } from "../data/body.ts";
import type { DayTotal } from "../data/food-log.ts";
import type { Macros } from "../data/foods.ts";
import { shortDate } from "../lib/dates.ts";
import { LINK, plural } from "./workout-common.tsx";

/** Progress › Food (#102): the average day against the goal, and every day in a chart. */

const KINDS = [
  { value: "kcal", label: "Calories", unit: "kcal" },
  { value: "protein_g", label: "Protein", unit: "g" },
  { value: "carbs_g", label: "Carbs", unit: "g" },
  { value: "fat_g", label: "Fat", unit: "g" },
  { value: "fibre_g", label: "Fibre", unit: "g" },
] as const;
type Kind = (typeof KINDS)[number]["value"];

const whole = (n: number) => Math.round(n).toLocaleString("en-GB");

export function FoodCard({
  days,
  goals,
  from,
  today,
}: {
  /** Days with food logged, oldest first. */
  days: readonly DayTotal[];
  goals: Macros | undefined;
  from: string;
  today: string;
}) {
  const [kind, setKind] = useState<Kind>("kcal");
  const { label, unit } = KINDS.find((k) => k.value === kind)!;
  const { points, trend } = useMemo(() => {
    // Today isn't over, so it would pull the line down.
    const all = days
      .filter((d) => d.date < today)
      .map((d) => ({ date: d.date, value: d.total[kind] }));
    const inRange = (p: { date: string }) => p.date >= from;
    // Averaged before cutting to the range, so its first days use the days before them.
    return { points: all.filter(inRange), trend: movingAverage(all).filter(inRange) };
  }, [days, kind, from, today]);
  const average = points.reduce((sum, p) => sum + p.value, 0) / points.length;
  const goal = goals?.[kind];
  const withUnit = (n: number) => `${whole(n)} ${unit}`;

  return (
    <Card role="group" aria-label="Food">
      <CardHeader>
        <CardTitle>Food</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {days.length === 0 ? (
          <p className="m-0 text-muted">
            Log what you eat in{" "}
            <Link to="/food" className={LINK}>
              Food
            </Link>{" "}
            to see how your days compare with your goal.
          </p>
        ) : (
          <>
            <Segmented
              aria-label="Food number"
              // All five on one row on a phone.
              className="max-sm:gap-1.5"
              value={kind}
              onValueChange={(v) => v && setKind(v as Kind)}
            >
              {KINDS.map((k) => (
                <SegmentedItem key={k.value} value={k.value} className="max-sm:grow max-sm:px-2">
                  {k.label}
                </SegmentedItem>
              ))}
            </Segmented>
            {points.length === 0 ? (
              <p className="m-0 text-muted">
                No full day with food in this time. Today counts from tomorrow.
              </p>
            ) : (
              <>
                <p className="m-0">
                  <strong className="tabular font-head text-hero">{whole(average)}</strong>{" "}
                  <span className="text-muted">
                    {unit} a day{goal ? ` · goal ${whole(goal)}` : ""}
                  </span>
                  <span className="block text-secondary text-muted">
                    Average of {plural(points.length, "day")} with food logged, not counting today.
                  </span>
                </p>
                <LineChart
                  points={points}
                  trend={trend}
                  goal={goal}
                  trendLabel="7-day average"
                  valueLabel="Each day"
                  from={from}
                  to={today}
                  label={`${label} chart`}
                  format={withUnit}
                  formatDate={(d) => shortDate(d, today)}
                />
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
