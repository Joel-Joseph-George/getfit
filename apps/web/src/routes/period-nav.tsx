import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Chevron } from "../components/ui/chevron.tsx";
import { DAY_LINK } from "./food-common.tsx";

/** The header of a page that shows one week or month: its name, and arrows to the ones beside it. */
export function PeriodNav({
  unit,
  title,
  back,
  to,
  before,
  after,
  replace = false,
}: {
  unit: "Week" | "Month";
  title: string;
  /** The link to the page this one belongs to. */
  back: ReactNode;
  to: "/food/week" | "/progress/week" | "/progress/month" | "/progress/calendar";
  before: { date?: string };
  /** Left out when there is nothing after it yet. */
  after?: { date?: string } | undefined;
  /** So "back" leaves the page instead of going through every week seen. */
  replace?: boolean;
}) {
  return (
    // On phones this is the page's header, like the day on Food.
    <nav
      className="flex min-h-tap justify-between gap-2 max-md:pr-11 md:items-center"
      aria-label={unit}
    >
      <div className="min-w-0">
        <h2 className="m-0 font-head text-title font-bold uppercase md:text-row-lg">{title}</h2>
        {back}
      </div>
      <div className="flex shrink-0 items-start max-md:-mt-1">
        <Link
          to={to}
          search={before}
          replace={replace}
          aria-label={`${unit} before`}
          className={DAY_LINK}
        >
          <Chevron to="left" />
        </Link>
        {after && (
          <Link
            to={to}
            search={after}
            replace={replace}
            aria-label={`${unit} after`}
            className={DAY_LINK}
          >
            <Chevron />
          </Link>
        )}
      </div>
    </nav>
  );
}
