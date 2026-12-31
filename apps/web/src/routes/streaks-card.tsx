import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import type { Streak } from "../data/streaks.ts";
import { LINK, plural } from "./workout-common.tsx";

/** Progress › Streaks (#50). Shown once there's something to count. */

export function StreaksCard({ food, training }: { food: Streak; training: Streak }) {
  if (food.longest === 0 && training.longest === 0) return null;
  return (
    <Card role="group" aria-label="Streaks" className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Streaks</CardTitle>
        <div className="-my-3 flex gap-5">
          <Link to="/progress/week" className={`${LINK} inline-flex min-h-tap items-center`}>
            This week
          </Link>
          <Link to="/progress/calendar" className={`${LINK} inline-flex min-h-tap items-center`}>
            Calendar
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        <dl className="m-0 grid grid-cols-2 gap-4">
          <Tile name="Food logged" unit="day" streak={food} todo="Log food today" />
          <Tile name="Trained" unit="week" streak={training} todo="Train this week" />
        </dl>
      </CardContent>
    </Card>
  );
}

function Tile({
  name,
  unit,
  streak: { now, longest, done },
  todo,
}: {
  name: string;
  unit: "day" | "week";
  streak: Streak;
  /** What makes today, or this week, count. */
  todo: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-secondary text-muted">{name}</dt>
      <dd className="m-0">
        <strong className="tabular font-head text-hero">{now}</strong>{" "}
        <span className="text-muted">{now === 1 ? unit : `${unit}s`} in a row</span>
        <span className="block text-secondary">
          {now === 0 ? `${todo} to start.` : done ? null : `${todo} to keep it.`}
        </span>
        {longest > 1 && (
          <span className="block text-secondary text-muted">
            {now === longest ? "Your longest yet" : `Longest: ${plural(longest, unit)}`}
          </span>
        )}
      </dd>
    </div>
  );
}
