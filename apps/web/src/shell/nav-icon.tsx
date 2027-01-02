import type { NavPath } from "./nav-items.ts";

/** Line icons for the bottom tabs, 24×24, drawn with square ends to match the type. */
const PATHS: Record<NavPath, string> = {
  // Fork and knife
  "/food": "M7 3v18M4 3v5q0 3 3 3t3-3V3M17 21V3q-3 2-3 7v3h3",
  // Dumbbell
  "/gym": "M8 12h8M6 6v12M3 9v6M18 6v12M21 9v6",
  // A rising line on its axes
  "/progress": "M4 3v17h17M8 15l4-5 3 3 5-7",
  // One person
  "/you": "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21q0-7 8-7t8 7",
};

export function NavIcon({ to }: { to: NavPath }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      <path d={PATHS[to]} />
    </svg>
  );
}
