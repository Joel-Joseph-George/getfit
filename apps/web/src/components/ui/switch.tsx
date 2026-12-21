import { Switch as SwitchPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

/** Toggle: 46×28. Off is grey, on is ink with a yellow knob. */
export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "relative inline-flex h-7 w-[46px] shrink-0 cursor-pointer items-center rounded-full border border-line-strong bg-line-strong p-0.5",
        "data-[state=checked]:border-ink data-[state=checked]:bg-ink dark:data-[state=checked]:border-faint",
        "disabled:cursor-not-allowed disabled:opacity-50",
        // A 44 px hit area around the 28 px track.
        "before:absolute before:-inset-2 before:content-['']",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-[22px] rounded-full bg-surface transition-transform data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-signal" />
    </SwitchPrimitive.Root>
  );
}
