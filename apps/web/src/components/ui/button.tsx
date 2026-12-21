import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

// docs/design/README.md › Buttons: primary = yellow fill with ink text, secondary =
// 1.5 px border on a clear fill, tertiary = underlined text link. Condensed caps.
// Every button is at least `tap` tall: 44 px, 56 px in Gym mode.
export const buttonVariants = cva(
  "inline-flex min-h-tap shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap font-head font-bold uppercase tracking-[0.02em] disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-signal text-on-signal",
        secondary: "border-[1.5px] border-text bg-transparent text-text",
        tertiary:
          "min-w-tap font-body font-semibold normal-case tracking-normal text-text underline underline-offset-4",
        // Selected chip / segment: ink fill (paper text) in light, the reverse in dark.
        solid: "bg-text text-bg",
      },
      size: {
        default: "px-4 text-row",
        sm: "px-3 text-body",
        lg: "min-h-tap-gym px-6 text-row-lg",
        icon: "size-tap p-0 text-row",
      },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
