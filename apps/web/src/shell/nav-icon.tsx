import type { NavPath } from "./nav-items.ts";

/** Line icons for the bottom tabs, 24×24, drawn with square ends to match the type. */
const PATHS: Record<NavPath, string> = {
  // Fork and knife
  "/food": "M7 3v18M4 3v5q0 3 3 3t3-3V3M17 21V3q-3 2-3 7v3h3",
  // Dumbbell
  "/gym": "M8 12h8M6 6v12M3 9v6M18 6v12M21 9v6",
  // A rising line on its axes
  "/progress": "M4 3v17h17M8 15l4-5 3 3 5-7",
  // Two people
  "/friends":
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2 20q0-6 7-6t7 6M15.5 4.5a3.5 3.5 0 0 1 0 6M18 14.5q4 1.2 4 5.5",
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
