import { useState, type ReactNode } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import { Card } from "../components/ui/card.tsx";
import { toShown, unitOf } from "../data/body.ts";
import type { CalendarData } from "../data/calendar.ts";
import { getDb, type GritleafDB } from "../data/db.ts";
import { weekNumbers } from "../data/week.ts";
import { addDays, isoDate, weekName, weekStart } from "../lib/dates.ts";
import { ErrorText } from "../lib/use-action.tsx";
import { AverageCard, kcal } from "./food-common.tsx";
import { PeriodNav } from "./period-nav.tsx";
import { useCalendar } from "./use-calendar.ts";
import { BACK_LINK, LINK, Page, plural } from "./workout-common.tsx";

/** Weekly summary (#102): food, training and weight of one week, next to the week before. */
export function WeekSummaryPage({
  db = getDb(),
  now = () => new Date(),
}: {
  db?: GritleafDB;
  now?: () => Date;
}) {
  const search = useSearch({ strict: false });
  const [today] = useState(() => isoDate(now()));
  const start = weekStart(search.date && search.date < today ? search.date : today);
  const data = useCalendar(db);
  // Links carry a day; this week is the default.
  const to = (day: string) => (day >= weekStart(today) ? {} : { date: day });
  const next = addDays(start, 7);

  return (
    <Page title="Weekly summary" quiet>
      <div className="flex max-w-2xl flex-col gap-3">
        <PeriodNav
          unit="Week"
          title={weekName(start, today)}
          back={
            <Link to="/progress" activeOptions={{ exact: true }} className={BACK_LINK}>
              Progress
            </Link>
          }
          to="/progress/week"
          before={{ date: addDays(start, -7) }}
          after={next <= today ? to(next) : undefined}
          replace
        />
        {data === undefined ? (
          <p className="m-0" role="status">
            Loading your week…
          </p>
        ) : data === "error" ? (
          <ErrorText>Couldn't load your week. Reload to try again.</ErrorText>
        ) : (
          <Week data={data} start={start} today={today} search={to(start)} />
        )}
      </div>
    </Page>
  );
}

function Week({
  data: { days, goals, units },
  start,
  today,
  search,
}: {
  data: CalendarData;
  start: string;
  today: string;
  search: { date?: string };
}) {
  const week = weekNumbers(days, start, today);
  const before = weekNumbers(days, addDays(start, -7), today);
  const whole = (n: number) => Math.round(n).toLocaleString("en-GB");
  const weight = (n: number) => toShown(n, "weight", units);
  const unit = unitOf("weight", units);
  // From the numbers as shown, so the three always add up.
  const change =
    week.weight_kg !== undefined && before.weight_kg !== undefined
      ? Math.round((weight(week.weight_kg) - weight(before.weight_kg)) * 10) / 10
      : undefined;

  const steps = week.steps !== undefined || before.steps !== undefined;

  return (
    <>
      <AverageCard
        average={week.food}
        days={week.foodDays}
        goals={goals}
        over={addDays(start, 7) <= today}
      >
        {before.food && (
          <p className="m-0 mt-1 text-secondary text-muted">
            Week before: {kcal(before.food.kcal)} kcal and {whole(before.food.protein_g)} g protein
            a day.
          </p>
        )}
        <Link to="/food/week" search={search} className={`${LINK} inline-flex min-h-tap items-end`}>
          Each day's food
        </Link>
      </AverageCard>
      <dl className="m-0 grid grid-cols-2 gap-3">
        <Tile
          name="Workouts"
          value={String(week.workouts)}
          note={`${before.workouts || "None"} the week before`}
        >
          {week.workouts > 0 && plural(week.sets, "set")}
        </Tile>
        <Tile
          name="Lifted"
          value={whole(week.volume_kg)}
          unit="kg"
          note={before.volume_kg > 0 ? `${whole(before.volume_kg)} kg the week before` : undefined}
        />
        <Tile
          name="Weight"
          // Alone in its row without steps.
          wide={!steps}
          {...(week.weight_kg === undefined
            ? { value: "–", note: "Not logged" }
            : {
                value: String(weight(week.weight_kg)),
                unit,
                note:
                  change === undefined
                    ? "Not logged the week before"
                    : change === 0
                      ? "Same as the week before"
                      : `${change > 0 ? "+" : "−"}${Math.abs(change)} ${unit} from the week before`,
              })}
        />
        {steps && (
          <Tile
            name="Steps a day"
            value={week.steps === undefined ? "–" : whole(week.steps)}
            {...(before.steps !== undefined && { note: `${whole(before.steps)} the week before` })}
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
