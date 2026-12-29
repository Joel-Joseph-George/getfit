import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

/**
 * A native select (so phones show their own picker) that looks like `Input`.
 * Without `appearance-none`, iPhones draw it small and rounded.
 */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className="relative block">
      <select
        data-slot="select"
        className={cn(
          "block min-h-tap w-full cursor-pointer appearance-none truncate border-[1.5px] border-text bg-surface pr-8 pl-3 text-body-lg text-text",
          className,
        )}
        {...props}
      />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2 size-4.5 -translate-y-1/2"
      >
        <path d="m5 9 7 7 7-7" />
      </svg>
    </span>
  );
}
