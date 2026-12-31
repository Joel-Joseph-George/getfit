import { Link } from "@tanstack/react-router";
import { Bar } from "../components/ui/bar.tsx";
import type { SkippedMeal } from "../data/db.ts";
import { weekSummary } from "../data/food-log.ts";
import { goalWithout } from "../data/skips.ts";
import { addDays, shortDay, weekName, weekStart } from "../lib/dates.ts";
import { ErrorText } from "../lib/use-action.tsx";
import { AverageCard, kcal, useDiary, useFoodPage, type FoodPageProps } from "./food-common.tsx";
import { PeriodNav } from "./period-nav.tsx";
import { BACK_LINK, Page } from "./workout-common.tsx";

/** Week view (#30): seven days against the calorie goal, and the average day. */
export function FoodWeekPage(props: FoodPageProps) {
  const { db, diary, today, date } = useFoodPage(props);
  const { state } = useDiary(db, diary, date, "week");
  const start = weekStart(date);
  // Links carry a day; today itself is the default.
  const to = (day: string) => (day >= today ? {} : { date: day });

  return (
    <Page title="Week" quiet>
      <div className="flex max-w-2xl flex-col gap-3">
        <PeriodNav
          unit="Week"
          title={weekName(start, today)}
          back={
            <Link to="/food" search={to(date)} className={BACK_LINK}>
              Food
            </Link>
          }
          to="/food/week"
          before={{ date: addDays(start, -7) }}
          after={addDays(start, 7) <= today ? to(addDays(start, 7)) : undefined}
        />
        {state.status === "loading" ? (
          <p className="m-0" role="status">
            Loading your week…
          </p>
        ) : state.status === "error" ? (
          <ErrorText>Couldn't load your food. Reload to try again.</ErrorText>
        ) : (
          <Week
            summary={weekSummary(state.logs, start, today)}
            goals={state.profile?.macro_targets}
            skips={state.skips}
            today={today}
            to={to}
          />
        )}
      </div>
    </Page>
  );
}

function Week({
  summary: { days, average, averageDays },
  goals,
  skips,
  today,
  to,
}: {
  summary: ReturnType<typeof weekSummary>;
  goals: Parameters<typeof AverageCard>[0]["goals"];
  skips: SkippedMeal[];
  today: string;
  to: (day: string) => { date?: string };
}) {
  // Without a goal, the bars compare the days with each other.
  const most = Math.max(...days.map((d) => d.total.kcal));
  // A day with a skipped meal had a lower goal.
  const scale = (date: string) =>
    goalWithout(
      goals,
      skips.filter((s) => s.date === date),
    )?.kcal ?? most;
  return (
    <>
      <AverageCard
        average={average}
        days={averageDays}
        goals={goals}
        over={addDays(days[0]!.date, 7) <= today}
      />
      <ul className="m-0 flex list-none flex-col p-0" aria-label="Days">
        {days.map(({ date, entries, total }) => (
          <li key={date} className="border-b border-line">
            {date > today ? (
              <span className="flex min-h-tap items-center py-2 text-muted">{shortDay(date)}</span>
            ) : (
              <Link
                to="/food"
                search={to(date)}
                className="flex min-h-tap items-center gap-3 py-2 text-text no-underline"
              >
                <span className="w-16 shrink-0">{date === today ? "Today" : shortDay(date)}</span>
                {entries > 0 ? (
                  <>
                    <Bar
                      size="lg"
                      value={Math.round(total.kcal)}
                      goal={scale(date)}
                      label={`${shortDay(date)} calories`}
                    />
                    <span className="w-16 shrink-0 text-right tabular font-head text-row font-bold">
                      {kcal(total.kcal)}
                      <span className="sr-only"> kcal</span>
                    </span>
                  </>
                ) : (
                  <span className="text-secondary text-muted">Nothing logged</span>
                )}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
