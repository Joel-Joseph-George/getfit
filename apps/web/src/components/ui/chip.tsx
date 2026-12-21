import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

/**
 * Chip (shadcn's Badge): 12 px text in a 1 px `line-strong` border. Used for
 * `custom` / `new` slots and source tags (USDA, INDB, Kerala recipe).
 */
export function Chip({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="chip"
      className={cn(
        "inline-flex items-center border border-line-strong px-1.5 text-label leading-[18px] tracking-normal text-muted",
        className,
      )}
      {...props}
    />
  );
}
