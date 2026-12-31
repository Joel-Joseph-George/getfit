/** Local calendar dates as YYYY-MM-DD, the form user rows store. */

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Local noon, so adding days never trips over a clock change. */
const atNoon = (date: string) => new Date(`${date}T12:00:00`);

export function addDays(date: string, days: number): string {
  const d = atNoon(date);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

/** True for a real calendar date written YYYY-MM-DD ("2026-02-30" isn't one). */
export function isIsoDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(atNoon(value).getTime()) &&
    isoDate(atNoon(value)) === value
  );
}

/** Whole days from one date to another. */
export function daysBetween(from: string, to: string): number {
  // Rounded: a clock change makes a day 23 or 25 hours long.
  return Math.round((atNoon(to).getTime() - atNoon(from).getTime()) / 86_400_000);
}

const shortDateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
/** "21 Dec", with the year when it isn't this one: "21 Dec 2025". */
export function shortDate(date: string, today: string): string {
  const text = shortDateFormat.format(atNoon(date));
  const year = date.slice(0, 4);
  return year === today.slice(0, 4) ? text : `${text} ${year}`;
}

/** The Monday of a date's week. */
export function weekStart(date: string): string {
  return addDays(date, -((atNoon(date).getDay() + 6) % 7));
}

const shortFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric" });
/** "Mon 21" */
export const shortDay = (date: string) => shortFormat.format(atNoon(date)).replace(",", "");

const monthFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });
/** "This week", "Last week", else "7 – 13 December" or "28 September – 4 October". */
export function weekName(start: string, today: string): string {
  const current = weekStart(today);
  if (start === current) return "This week";
  if (start === addDays(current, -7)) return "Last week";
  const [from, to] = [start, addDays(start, 6)].map((d) => monthFormat.format(atNoon(d)));
  const sameMonth = start.slice(0, 7) === addDays(start, 6).slice(0, 7);
  return `${sameMonth ? from!.split(" ")[0] : from} – ${to}`;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** "Monday 21 December" */
export const fullDate = (date: string) => dayFormat.format(atNoon(date)).replace(",", "");

/** "Today", "Yesterday", else "Monday 21 December". */
export function dayName(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return fullDate(date);
}

/** The first day of the month `months` away from a date's month. */
export function monthStart(date: string, months = 0): string {
  const d = atNoon(date);
  return isoDate(new Date(d.getFullYear(), d.getMonth() + months, 1, 12));
}

/** A date's month in weeks from Monday to Sunday; undefined for days of other months. */
export function monthWeeks(date: string): (string | undefined)[][] {
  const [first, next] = [monthStart(date), monthStart(date, 1)];
  const weeks: (string | undefined)[][] = [];
  for (let monday = weekStart(first); monday < next; monday = addDays(monday, 7))
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const day = addDays(monday, i);
        return day >= first && day < next ? day : undefined;
      }),
    );
  return weeks;
}

const monthYearFormat = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });
/** "December 2026" */
export const monthName = (date: string) => monthYearFormat.format(atNoon(date));

/** Whether a date box holds a real day, and not a coming one. */
export const isPastOrToday = (date: string, today: string) => isIsoDate(date) && date <= today;
