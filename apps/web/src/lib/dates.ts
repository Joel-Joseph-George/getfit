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

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** "Today", "Yesterday", else "Monday 21 December". */
export function dayName(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return dayFormat.format(atNoon(date)).replace(",", "");
}
