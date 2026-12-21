import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

// Meal-slot card states from docs/design/README.md › Components.
const cardVariants = cva("bg-surface p-3.5 text-text", {
  variants: {
    state: {
      default: "border border-line",
      /** The next slot: 2 px ink border. */
      next: "border-2 border-text",
      /** A skipped slot: dashed border, no fill. */
      skipped: "border border-dashed border-line-strong bg-transparent",
    },
  },
  defaultVariants: { state: "default" },
});

export function Card({
  className,
  state,
  ...props
}: ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return <div data-slot="card" className={cn(cardVariants({ state }), className)} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn("flex items-baseline justify-between gap-3", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentProps<"h3">) {
  return (
    <h3
      data-slot="card-title"
      className={cn(
        "m-0 font-head text-card-title font-bold uppercase md:text-card-title-lg",
        className,
      )}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("mt-2", className)} {...props} />;
}
