/** Rows of data as CSV, for spreadsheets. */

type Cell = string | number | boolean | undefined;

/** { a: { b: 1 }, c: [..] } → { "a.b": 1, c: "[..]" }: one level per dot, lists as JSON. */
function flatten(value: object, prefix = ""): Record<string, Cell> {
  return Object.assign(
    {},
    ...Object.entries(value).map(([key, v]: [string, unknown]) => {
      if (Array.isArray(v)) return { [prefix + key]: JSON.stringify(v) };
      if (typeof v === "object" && v !== null) return flatten(v, `${prefix}${key}.`);
      return { [prefix + key]: v as Cell };
    }),
  ) as Record<string, Cell>;
}

function cell(value: Cell): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return String(value);
  // A spreadsheet runs text that starts like a formula; a leading ' stops it.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** A header row, then one line per row. Columns are every key any row has. */
export function toCsv(rows: readonly object[]): string {
  const flat = rows.map((r) => flatten(r));
  const columns = [...new Set(flat.flatMap((r) => Object.keys(r)))];
  // The mark at the start tells Excel it's UTF-8, or Malayalam names turn to noise.
  return `\uFEFF${[columns, ...flat.map((r) => columns.map((c) => r[c]))]
    .map((line) => line.map(cell).join(","))
    .join("\r\n")}\r\n`;
}
