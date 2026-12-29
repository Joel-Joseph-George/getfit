import { cn } from "../../lib/utils.ts";

/** A square-cut arrow for "back", "on" and rows that open something. */
export function Chevron({
  to = "right",
  className,
}: {
  to?: "left" | "right";
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
      className={cn("size-6 shrink-0", to === "left" && "rotate-180", className)}
    >
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}
