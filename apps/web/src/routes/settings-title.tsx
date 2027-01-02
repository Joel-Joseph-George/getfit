import { Link } from "@tanstack/react-router";
import { cn } from "../lib/utils.ts";
import { BACK_LINK } from "./workout-common.tsx";

/** The title of a page opened from You, with the way back: the installed app has no back button. */
export function SettingsTitle({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("mb-4", className)}>
      <h1 id="page-title" className="page-title mb-2">
        {children}
      </h1>
      <Link to="/you" className={BACK_LINK}>
        You
      </Link>
    </div>
  );
}
