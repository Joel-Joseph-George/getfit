import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Chevron } from "../components/ui/chevron.tsx";
import { toShown, unitOf } from "../data/body.ts";
import { loadCalendar, type CalendarData, type CalendarDay } from "../data/calendar.ts";
import { getDb, type GritleafDB } from "../data/db.ts";
import {
  addDays,
  dayName,
  fullDate,
  isoDate,
  monthName,
  monthStart,
  monthWeeks,
} from "../lib/dates.ts";
import { ErrorText } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import { DAY_LINK, kcal } from "./food-common.tsx";
import { BACK_LINK, Page, plural, summaryLine } from "./workout-common.tsx";

/** Calendar (#102): a month at a glance, and everything logged on the chosen day. */

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const NOTHING: CalendarDay = { workouts: [] };

export function CalendarPage({
  db = getDb(),
  now = () => new Date(),
}: {
  db?: GritleafDB;
  now?: () => Date;
}) {
  const search = useSearch({ strict: false });
  const [today] = useState(() => isoDate(now()));
  const chosen = search.date && search.date < today ? search.date : today;
  const [data, setData] = useState<CalendarData | "error">();
  useEffect(() => {
    let live = true;
    loadCalendar(db).then(
      (loaded) => live && setData(loaded),
      (cause: unknown) => {
        console.error("Loading the calendar failed", cause);
        if (live) setData("error");
      },
    );
    return () => {
      live = false;
    };
  }, [db]);

  const first = monthStart(chosen);
  const next = monthStart(chosen, 1);
  // Links carry a day; today itself is the default.
  const to = (day: string) => (day >= today ? {} : { date: day });
  const loaded = data === "error" ? undefined : data;

  return (
    <Page title="Calendar" quiet>
      <div className="flex max-w-3xl flex-col gap-3 lg:max-w-none">
        {/* On phones this is the page's header, like the week on Food. */}
        <nav
          className="flex min-h-tap justify-between gap-2 max-md:pr-11 md:items-center"
          aria-label="Month"
        >
          <div className="min-w-0">
            <h2 className="m-0 font-head text-title font-bold uppercase md:text-row-lg">
              {monthName(first)}
            </h2>
            <Link to="/progress" activeOptions={{ exact: true }} className={BACK_LINK}>
              Progress
            </Link>
          </div>
          <div className="flex shrink-0 items-start max-md:-mt-1">
            <Link
              to="/progress/calendar"
              search={to(addDays(first, -1))}
              replace
              aria-label="Month before"
              className={DAY_LINK}
            >
              <Chevron to="left" />
            </Link>
            {next <= today && (
              <Link
                to="/progress/calendar"
                search={to(monthStart(today) === next ? today : next)}
                replace
                aria-label="Month after"
                className={DAY_LINK}
              >
                <Chevron />
              </Link>
            )}
          </div>
        </nav>
        {data === "error" && (
          <ErrorText>Couldn't load your calendar. Reload to try again.</ErrorText>
        )}
        {data === undefined && (
          <p className="m-0" role="status">
            Loading your calendar…
          </p>
        )}
        {loaded && (
          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
            <Month data={loaded} chosen={chosen} today={today} to={to} />
            <Day
              data={loaded}
              day={loaded.days.get(chosen) ?? NOTHING}
              date={chosen}
              today={today}
              search={to(chosen)}
            />
          </div>
        )}
      </div>
    </Page>
  );
}

function Month({
  data: { days, goals },
  chosen,
  today,
  to,
}: {
  data: CalendarData;
  chosen: string;
  today: string;
  to: (day: string) => { date?: string };
}) {
  const weeks = useMemo(() => monthWeeks(chosen), [chosen]);
  const past = weeks.flat().flatMap((d) => (d && d <= today ? (days.get(d) ?? []) : []));
  const workouts = past.reduce((n, d) => n + d.workouts.length, 0);
  const eaten = past.filter((d) => d.food).length;

  return (
    <div>
      {/* Wider by the spacing around it, so the days line up with the rest of the page. */}
      <table className="-mx-1 w-[calc(100%+8px)] table-fixed border-separate border-spacing-1">
        <caption className="sr-only">{monthName(chosen)}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th
                key={name}
                scope="col"
                abbr={name}
                className="pb-1 text-label font-semibold text-muted"
              >
                {name.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.find(Boolean)}>
              {week.map((date, i) => (
                <td key={date ?? i} className="p-0">
                  {date && date <= today ? (
                    <Link
                      to="/progress/calendar"
                      search={to(date)}
                      replace
                      resetScroll={false}
                      aria-label={inWords(date, days.get(date))}
                      // Without this, today's link (no date) counts as current on every day.
                      activeOptions={{ exact: true }}
                      aria-current={date === chosen ? "page" : undefined}
                      className={cn(
                        "flex min-h-12 flex-col items-center justify-between border border-line px-1.5 pt-2 pb-1.5 text-row leading-none tabular no-underline",
                        days.get(date)?.workouts.length
                          ? "border-text bg-text font-bold text-bg"
                          : "bg-surface text-text",
                        date === chosen && "outline-2 outline-offset-1 outline-text",
                      )}
                    >
                      {Number(date.slice(-2))}
                      <FoodMark eaten={days.get(date)?.food?.total.kcal} goal={goals?.kcal} />
                    </Link>
                  ) : (
                    date && (
                      <span className="flex min-h-12 justify-center border border-transparent pt-2 text-row leading-none tabular text-muted">
                        {Number(date.slice(-2))}
                      </span>
                    )
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 mt-2">
        {plural(workouts, "workout")} · food logged on {plural(eaten, "day")}
      </p>
      <p
        className="m-0 mt-1 flex flex-wrap gap-x-4 gap-y-1 text-secondary text-muted"
        aria-hidden="true"
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-3 bg-text" /> Trained
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-1 w-5 bg-text" />{" "}
          {goals ? "Calories, up to your goal" : "Food logged"}
        </span>
      </p>
    </div>
  );
}

/** A thin bar: how much of the calorie goal was eaten, or just that something was. */
function FoodMark({ eaten, goal }: { eaten: number | undefined; goal: number | undefined }) {
  if (eaten === undefined) return null;
  const share = goal ? Math.min(1, eaten / goal) : 1;
  return (
    <span className="relative block h-1 w-full" data-testid="food-mark">
      <span className="absolute inset-0 bg-current opacity-25" />
      <span className="absolute inset-y-0 left-0 bg-current" style={{ width: `${share * 100}%` }} />
    </span>
  );
}

/** "Monday 21 December, 1 workout, 1,757 kcal" */
function inWords(date: string, day: CalendarDay = NOTHING): string {
  return [
    fullDate(date),
    ...(day.workouts.length > 0 ? [plural(day.workouts.length, "workout")] : []),
    ...(day.food ? [`${kcal(day.food.total.kcal)} kcal`] : []),
  ].join(", ");
}

function Day({
  data: { goals, units },
  day: { food, workouts, weight_kg, steps },
  date,
  today,
  search,
}: {
  data: CalendarData;
  day: CalendarDay;
  date: string;
  today: string;
  search: { date?: string };
}) {
  return (
    <Card role="group" aria-label="Chosen day">
      <CardHeader>
        <CardTitle aria-live="polite">{dayName(date, today)}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="m-0 flex list-none flex-col p-0">
          <Row
            name="Food"
            value={food ? `${kcal(food.total.kcal)} kcal` : "Nothing logged"}
            more={
              food &&
              [
                `${Math.round(food.total.protein_g)} g protein`,
                ...(goals ? [`goal ${kcal(goals.kcal)} kcal`] : []),
              ].join(" · ")
            }
            link={(children, className) => (
              <Link to="/food" search={search} className={className}>
                {children}
              </Link>
            )}
          />
          {workouts.map((s) => (
            <Row
              key={s.session.id}
              name="Workout"
              more={summaryLine(s)}
              link={(children, className) => (
                <Link
                  to="/gym/workouts/$sessionId"
                  params={{ sessionId: s.session.id }}
                  className={className}
                >
                  {children}
                </Link>
              )}
            />
          ))}
          {weight_kg !== undefined && (
            <Row
              name="Weight"
              value={`${toShown(weight_kg, "weight", units)} ${unitOf("weight", units)}`}
            />
          )}
          {steps !== undefined && <Row name="Steps" value={steps.toLocaleString("en-GB")} />}
        </ul>
      </CardContent>
    </Card>
  );
}

function Row({
  name,
  value,
  more,
  link,
}: {
  name: string;
  value?: string;
  more?: string | undefined;
  link?: (children: ReactNode, className: string) => ReactNode;
}) {
  const content = (
    <>
      <span className="min-w-0">
        {name}
        {more && <span className="block text-secondary text-muted">{more}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-1 tabular font-head text-row font-bold">
        {value}
        {link && <Chevron className="size-5 text-muted" />}
      </span>
    </>
  );
  const className = "flex min-h-tap items-center justify-between gap-3 py-2 text-text no-underline";
  return (
    <li className="border-t border-line">
      {link ? link(content, className) : <div className={className}>{content}</div>}
    </li>
  );
}
