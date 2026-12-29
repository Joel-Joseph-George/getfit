import { Label as LabelPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

/** Text field: a 1.5 px ink border on the surface colour, 44 px tall. */
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "block min-h-tap w-full border-[1.5px] border-text bg-surface px-3 text-body-lg text-text placeholder:text-muted",
        "disabled:cursor-not-allowed disabled:opacity-50",
        // iPhones centre a date and draw it at the top of its box.
        props.type === "date" && "flex appearance-none items-center",
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn("mb-1.5 block text-secondary text-muted", className)}
      {...props}
    />
  );
}

/** Section label: 12 px caps, tracking 0.1em. */
export function SectionLabel({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="section-label"
      className={cn("m-0 text-label font-medium uppercase text-muted", className)}
      {...props}
    />
  );
}
