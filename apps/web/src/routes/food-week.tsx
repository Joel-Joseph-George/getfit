import { Link } from "@tanstack/react-router";
import { Bar } from "../components/ui/bar.tsx";
import { Card } from "../components/ui/card.tsx";
import { Chevron } from "../components/ui/chevron.tsx";
import { weekSummary } from "../data/food-log.ts";
import { addDays, shortDay, weekName, weekStart } from "../lib/dates.ts";
import { ErrorText } from "../lib/use-action.tsx";
import {
  DAY_LINK,
  kcal,
  MacroRow,
  useDiary,
  useFoodPage,
  type FoodPageProps,
} from "./food-common.tsx";
import { BACK_LINK, Page, plural } from "./workout-common.tsx";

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
        {/* On phones this is the page's header, like the day on Food. */}
        <nav
          className="flex min-h-tap justify-between gap-2 max-md:pr-11 md:items-center"
          aria-label="Week"
        >
          <div className="min-w-0">
            <h2 className="m-0 font-head text-title font-bold uppercase md:text-row-lg">
              {weekName(start, today)}
            </h2>
            <Link to="/food" search={to(date)} className={BACK_LINK}>
              Food
            </Link>
          </div>
          <div className="flex shrink-0 items-start max-md:-mt-1">
            <Link
              to="/food/week"
              search={{ date: addDays(start, -7) }}
              aria-label="Week before"
              className={DAY_LINK}
            >
              <Chevron to="left" />
            </Link>
            {addDays(start, 7) <= today && (
              <Link
                to="/food/week"
                search={to(addDays(start, 7))}
                aria-label="Week after"
                className={DAY_LINK}
              >
                <Chevron />
              </Link>
            )}
          </div>
        </nav>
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
  today,
  to,
}: {
  summary: ReturnType<typeof weekSummary>;
  goals: Parameters<typeof MacroRow>[0]["goals"];
  today: string;
  to: (day: string) => { date?: string };
}) {
  // Without a goal, the bars compare the days with each other.
  const scale = goals?.kcal ?? Math.max(...days.map((d) => d.total.kcal));
  return (
    <>
      <Card data-theme="dark" className="border-0 bg-raised" data-testid="week-average">
        {average ? (
          <>
            <p className="m-0 mb-2">
              <strong className="tabular font-head text-hero">{kcal(average.kcal)}</strong>{" "}
              <span className="text-muted">
                kcal a day{goals ? ` · goal ${kcal(goals.kcal)}` : ""}
              </span>
            </p>
            <MacroRow macros={average} goals={goals} />
            <p className="m-0 mt-2 text-secondary text-muted">
              Average of {plural(averageDays, "day")} with food logged, not counting today.
            </p>
          </>
        ) : (
          <p className="m-0 text-muted">Your average day shows here after a full day of logging.</p>
        )}
      </Card>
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
                      goal={scale}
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
