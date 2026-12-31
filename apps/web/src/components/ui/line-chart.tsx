import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { nearest, niceTicks } from "../../lib/chart.ts";
import { daysBetween } from "../../lib/dates.ts";

export interface ChartPoint {
  date: string;
  value: number;
}

/**
 * A line over time in ink, the latest point in yellow. With `trend`, the trend
 * is the line and the values are small grey dots behind it; a `goal` is a dashed
 * line across. Moving over the
 * chart (or the arrow keys) reads out any point; the readout has a fixed place,
 * so a finger never covers it.
 *
 * Shapes are drawn in a stretched 100 × 100 box with non-scaling strokes, and
 * the text is HTML, so nothing needs measuring.
 */
export function LineChart({
  points,
  trend,
  goal,
  from,
  to,
  label,
  valueLabel,
  trendLabel,
  format,
  formatDate,
}: {
  /** Oldest first, inside from…to, at least one. */
  points: readonly ChartPoint[];
  /** One for each point. */
  trend?: readonly ChartPoint[];
  goal?: number | undefined;
  from: string;
  to: string;
  label: string;
  /** What a point is called when there's a trend too. */
  valueLabel?: string;
  trendLabel?: string;
  format: (value: number) => string;
  formatDate: (date: string) => string;
}) {
  const [active, setActive] = useState<number>();
  const last = points.length - 1;
  // The points can change under an old position.
  const at = Math.min(active ?? last, last);

  const line = trend ?? points;
  const values = [...points, ...line].map((p) => p.value).concat(goal ?? []);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const [low, high] = [ticks[0]!, ticks.at(-1)!];
  const span = Math.max(1, daysBetween(from, to));
  const x = (date: string) => (daysBetween(from, date) / span) * 100;
  const y = (value: number) => 100 - ((value - low) / (high - low)) * 100;
  const xs = points.map((p) => x(p.date));
  const spot = (p: ChartPoint) => `M${x(p.date)} ${y(p.value)}h0`;
  const newest = line[last]!;
  const read = points[at]!;
  const readTrend = trend?.[at];
  const text = `${formatDate(read.date)}: ${format(read.value)}${
    readTrend ? `, ${trendLabel} ${format(readTrend.value)}` : ""
  }`;

  function point(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width > 0) setActive(nearest(xs, ((e.clientX - box.left) / box.width) * 100));
  }
  function key(e: KeyboardEvent) {
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setActive(Math.max(0, Math.min(last, next)));
  }

  return (
    <div data-slot="line-chart">
      <p className="m-0 mb-3 text-secondary" data-testid="chart-readout">
        <span className="text-muted">{formatDate(read.date)}</span>{" "}
        <strong className="tabular">{format(read.value)}</strong>
        {readTrend && (
          <span className="text-muted">
            {" "}
            · {trendLabel} <span className="tabular">{format(readTrend.value)}</span>
          </span>
        )}
      </p>
      <div className="flex h-44 gap-2">
        <div className="relative w-9 shrink-0 text-secondary text-muted" aria-hidden>
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-0 -translate-y-1/2 tabular"
              style={{ top: `${y(t)}%` }}
            >
              {high >= 10_000 && t !== 0 ? `${t / 1000}k` : t}
            </span>
          ))}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={at}
          aria-valuetext={text}
          className="relative flex-1 touch-pan-y"
          onPointerDown={point}
          onPointerMove={point}
          onPointerLeave={() => setActive(undefined)}
          onBlur={() => setActive(undefined)}
          onKeyDown={key}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden
            className="absolute inset-0 size-full overflow-visible *:[vector-effect:non-scaling-stroke]"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {ticks.map((t) => (
              <path key={t} d={`M0 ${y(t)}H100`} className="stroke-line" />
            ))}
            {goal !== undefined && (
              <path
                data-testid="chart-goal"
                d={`M0 ${y(goal)}H100`}
                className="stroke-muted"
                strokeWidth={1.5}
                strokeDasharray="4 5"
              />
            )}
            {active !== undefined && (
              <path d={`M${xs[at]} 0V100`} className="stroke-muted" strokeWidth={1} />
            )}
            {trend && (
              <path d={points.map(spot).join("")} className="stroke-faint" strokeWidth={5} />
            )}
            <path
              data-testid="chart-line"
              d={line.map((p, i) => `${i ? "L" : "M"}${x(p.date)} ${y(p.value)}`).join("")}
              className="stroke-text"
              strokeWidth={2}
            />
            {!trend && (
              <path d={points.map(spot).join("")} className="stroke-text" strokeWidth={6} />
            )}
            <path d={spot(newest)} className="stroke-text" strokeWidth={12} />
            <path d={spot(newest)} className="stroke-signal" strokeWidth={8} />
            {active !== undefined && (
              <path d={spot(line[at]!)} className="stroke-text" strokeWidth={10} />
            )}
          </svg>
        </div>
      </div>
      <div className="mt-2 ml-11 flex justify-between text-secondary text-muted">
        <span>{formatDate(from)}</span>
        <span>{formatDate(to)}</span>
      </div>
      {trend && (
        <p className="m-0 mt-1 flex flex-wrap gap-x-4 text-secondary text-muted" aria-hidden>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-text" />
            {trendLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-1.5 rounded-full bg-faint" />
            {valueLabel}
          </span>
          {goal !== undefined && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-4 border-t-2 border-dashed border-muted" />
              Goal {format(goal)}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
