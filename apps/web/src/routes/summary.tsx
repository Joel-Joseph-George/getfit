import { type ReactNode } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import { Card } from "../components/ui/card.tsx";
import { toShown, unitOf } from "../data/body.ts";
import type { CalendarData } from "../data/calendar.ts";
import { getDb, type GritleafDB } from "../data/db.ts";
import { compareMonth, compareWeek, type Comparison } from "../data/period.ts";
import { addDays, monthName, monthStart, weekName, weekStart } from "../lib/dates.ts";
import { ErrorText } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import { useToday } from "../lib/use-today.ts";
import { AverageCard, kcal } from "./food-common.tsx";
import { PeriodNav } from "./period-nav.tsx";
import { useCalendar } from "./use-calendar.ts";
import { BACK_LINK, LINK, Page, plural } from "./workout-common.tsx";

/** Weekly and monthly summary (#102): food, training and weight next to the week or month before. */

interface SummaryProps {
  db?: GritleafDB;
  now?: () => Date;
}

/** What differs between a week and a month. */
const PERIODS = {
  week: {
    title: "Weekly summary",
    to: "/progress/week",
    startOf: weekStart,
    move: (start: string, by: 1 | -1) => addDays(start, by * 7),
    name: weekName,
    compare: compareWeek,
  },
  month: {
    title: "Monthly summary",
    to: "/progress/month",
    startOf: (date: string) => monthStart(date),
    move: monthStart,
    name: (start: string) => monthName(start),
    compare: compareMonth,
  },
} as const;
type Unit = keyof typeof PERIODS;

export const WeekSummaryPage = (props: SummaryProps) => <SummaryPage unit="week" {...props} />;
export const MonthSummaryPage = (props: SummaryProps) => <SummaryPage unit="month" {...props} />;

function SummaryPage({
  unit,
  db = getDb(),
  now = () => new Date(),
}: SummaryProps & { unit: Unit }) {
  const { title, to: path, startOf, move, name, compare } = PERIODS[unit];
  const search = useSearch({ strict: false });
  const today = useToday(now);
  const chosen = search.date && search.date < today ? search.date : today;
  const start = startOf(chosen);
  const data = useCalendar(db);
  // Links carry a day; this week or month is the default.
  const to = (day: string) => (day >= startOf(today) ? {} : { date: day });
  const next = move(start, 1);

  return (
    <Page title={title} quiet>
      <div className="flex max-w-2xl flex-col gap-3">
        <PeriodNav
          unit={unit === "week" ? "Week" : "Month"}
          title={name(start, today)}
          back={
            <Link to="/progress" activeOptions={{ exact: true }} className={BACK_LINK}>
              Progress
            </Link>
          }
          to={path}
          before={{ date: move(start, -1) }}
          after={next <= today ? to(next) : undefined}
          replace
        />
        <UnitSwitch unit={unit} date={chosen < today ? chosen : undefined} />
        {data === undefined ? (
          <p className="m-0" role="status">
            Loading your {unit}…
          </p>
        ) : data === "error" ? (
          <ErrorText>{`Couldn't load your ${unit}. Reload to try again.`}</ErrorText>
        ) : (
          <Numbers
            data={data}
            unit={unit}
            comparison={compare(data.days, start, today)}
            today={today}
            search={to(start)}
          />
        )}
      </div>
    </Page>
  );
}

/** Week or month, around the same day. */
function UnitSwitch({ unit, date }: { unit: Unit; date: string | undefined }) {
  return (
    <nav className="flex gap-2" aria-label="Summary of">
      {(["week", "month"] as const).map((u) => (
        <Link
          key={u}
          to={PERIODS[u].to}
          search={date ? { date } : {}}
          // So "back" still goes to Progress.
          replace
          aria-current={u === unit ? "page" : undefined}
          className={cn(
            "inline-flex min-h-tap items-center border px-3.5 font-head text-row font-semibold no-underline",
            u === unit ? "border-text bg-text text-bg" : "border-line-strong bg-surface text-text",
          )}
        >
          {u === "week" ? "Week" : "Month"}
        </Link>
      ))}
    </nav>
  );
}

function Numbers({
  data: { goals, units },
  unit,
  comparison: { now, before, beforeSoFar, until, end },
  today,
  search,
}: {
  data: CalendarData;
  unit: Unit;
  comparison: Comparison;
  today: string;
  search: { date?: string };
}) {
  const whole = (n: number) => Math.round(n).toLocaleString("en-GB");
  const weight = (n: number) => toShown(n, "weight", units);
  const weightUnit = unitOf("weight", units);
  const theOneBefore = `the ${unit} before`;
  // Totals of a month that's still running, next to the same days of the last one.
  const soFar = until ? `by ${until}` : theOneBefore;
  // From the numbers as shown, so the three always add up.
  const change =
    now.weight_kg !== undefined && before.weight_kg !== undefined
      ? Math.round((weight(now.weight_kg) - weight(before.weight_kg)) * 10) / 10
      : undefined;

  const steps = now.steps !== undefined || before.steps !== undefined;
  const dayLink = `${LINK} inline-flex min-h-tap items-end`;

  return (
    <>
      <AverageCard
        average={now.food}
        days={now.foodDays}
        goals={goals}
        over={end < today}
        unit={unit}
      >
        {before.food && (
          <p className="m-0 mt-1 text-secondary text-muted">
            {unit === "week" ? "Week" : "Month"} before: {kcal(before.food.kcal)} kcal and{" "}
            {whole(before.food.protein_g)} g protein a day.
          </p>
        )}
        {unit === "week" ? (
          <Link to="/food/week" search={search} className={dayLink}>
            Each day's food
          </Link>
        ) : (
          <Link
            to="/progress/calendar"
            search={end < today ? { date: end } : {}}
            className={dayLink}
          >
            Day by day
          </Link>
        )}
      </AverageCard>
      <dl className="m-0 grid grid-cols-2 gap-3">
        <Tile
          name="Workouts"
          value={String(now.workouts)}
          note={`${beforeSoFar.workouts || "None"} ${soFar}`}
        >
          {now.workouts > 0 && plural(now.sets, "set")}
        </Tile>
        <Tile
          name="Lifted"
          value={whole(now.volume_kg)}
          unit="kg"
          note={
            beforeSoFar.volume_kg > 0 ? `${whole(beforeSoFar.volume_kg)} kg ${soFar}` : undefined
          }
        />
        <Tile
          name={unit === "week" ? "Weight" : "Average weight"}
          // Alone in its row without steps.
          wide={!steps}
          {...(now.weight_kg === undefined
            ? { value: "–", note: "Not logged" }
            : {
                value: String(weight(now.weight_kg)),
                unit: weightUnit,
                note:
                  change === undefined
                    ? `Not logged ${theOneBefore}`
                    : change === 0
                      ? `Same as ${theOneBefore}`
                      : `${change > 0 ? "+" : "−"}${Math.abs(change)} ${weightUnit} from ${theOneBefore}`,
              })}
        />
        {steps && (
          <Tile
            name="Steps a day"
            value={now.steps === undefined ? "–" : whole(now.steps)}
            {...(before.steps !== undefined && {
              note: `${whole(before.steps)} ${theOneBefore}`,
            })}
          />
        )}
      </dl>
    </>
  );
}

function Tile({
  name,
  value,
  unit,
  note,
  wide = false,
  children,
}: {
  name: string;
  value: string;
  unit?: string;
  note?: string | undefined;
  wide?: boolean;
  children?: ReactNode;
}) {
  return (
    <Card className={wide ? "col-span-2" : undefined}>
      <dt className="text-secondary text-muted">{name}</dt>
      <dd className="m-0">
        <strong className="tabular font-head text-title">{value}</strong>
        {unit && <span className="text-muted"> {unit}</span>}
        {children && <span className="text-muted"> {children}</span>}
        {note && <span className="block text-secondary text-muted">{note}</span>}
      </dd>
    </Card>
  );
}
