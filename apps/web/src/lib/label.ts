/** "ez-bar" → "EZ bar", "smith-machine" → "Smith machine". */
export function label(value: string): string {
  if (value === "ez-bar") return "EZ bar";
  const words = value.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * "ex:barbell-bench-press" → "Barbell bench press": close to its name, and readable, for where
 * the exercise library isn't loaded (yet).
 */
export const nameFromId = (id: string) => (id.startsWith("ex:") ? label(id.slice(3)) : id);
