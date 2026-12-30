import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import type { Energy, EnergyDay } from "../data/energy.ts";
import { shortDate } from "../lib/dates.ts";

/** Progress › Eaten and burned (#46): the average day, and the last seven. */

const DAYS_SHOWN = 7;
const kcal = (n: number) => Math.round(n).toLocaleString("en-GB");
/** Of the rounded numbers, so that it fits the two beside it. */
const difference = ({ eaten, burned }: Pick<EnergyDay, "eaten" | "burned">) =>
  Math.round(eaten) - Math.round(burned);
const signed = (n: number) => (n > 0 ? `+${kcal(n)}` : n < 0 ? `−${kcal(-n)}` : "0");
const inWords = (n: number) =>
  n === 0
    ? "You ate as much as you burned"
    : `You ate ${kcal(Math.abs(n))} kcal ${n < 0 ? "less" : "more"} than you burned`;

const HEAD = "py-1 text-label font-semibold text-muted";
const CELL = "tabular border-t border-line py-2 text-right";

export function EnergyCard({ data, from, today }: { data: Energy; from: string; today: string }) {
  // Today isn't over, neither the eating nor the burning.
  const days = data.days.filter((d) => d.date >= from && d.date < today);
  const mean = (key: "eaten" | "burned") => days.reduce((sum, d) => sum + d[key], 0) / days.length;
  const average = { eaten: mean("eaten"), burned: mean("burned") };

  return (
    <Card role="group" aria-label="Eaten and burned">
      <CardHeader>
        <CardTitle>Eaten and burned</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!data.ready ? (
          <p className="m-0">
            To see what you burn, add your sex, birth date and height in{" "}
            <Link to="/profile" className="text-text underline underline-offset-4">
              your profile
            </Link>
            , and log your weight.
          </p>
        ) : days.length === 0 ? (
          <p className="m-0 text-muted">
            No full day in this time has both food and active energy. Log what you eat, and it shows
            up here tomorrow.
          </p>
        ) : (
          <>
            <p className="m-0">
              <strong className="font-head text-row-lg">{inWords(difference(average))}</strong>
              <span className="block text-secondary text-muted">
                {days.length === 1 ? "On one day" : `On an average day, from ${days.length} days`}
              </span>
            </p>
            <table className="w-full border-collapse">
              <caption className="sr-only">Energy by day, in kcal</caption>
              <thead>
                <tr>
                  <th scope="col" className={`${HEAD} text-left`}>
                    kcal
                  </th>
                  {["Eaten", "Burned", "Difference"].map((name) => (
                    <th key={name} scope="col" className={`${HEAD} text-right`}>
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.length > 1 && (
                  <Row name="Average" energy={average} className="font-semibold" />
                )}
                {days
                  .slice(-DAYS_SHOWN)
                  .toReversed()
                  .map((day) => (
                    <Row key={day.date} name={shortDate(day.date, today)} energy={day} />
                  ))}
              </tbody>
            </table>
          </>
        )}
        <p className="m-0 text-secondary text-muted">
          Burned is an estimate: what your body uses at rest, from your height, weight, age and sex,
          plus the active energy from Apple Health. Food you didn't log is missing from Eaten.
        </p>
      </CardContent>
    </Card>
  );
}

function Row({
  name,
  energy,
  className,
}: {
  name: string;
  energy: Pick<EnergyDay, "eaten" | "burned">;
  className?: string;
}) {
  return (
    <tr className={className}>
      <th scope="row" className="border-t border-line py-2 text-left [font-weight:inherit]">
        {name}
      </th>
      <td className={CELL}>{kcal(energy.eaten)}</td>
      <td className={CELL}>{kcal(energy.burned)}</td>
      <td className={CELL}>{signed(difference(energy))}</td>
    </tr>
  );
}
