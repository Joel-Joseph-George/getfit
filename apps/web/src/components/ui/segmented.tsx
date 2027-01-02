import { ToggleGroup } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

/**
 * Segmented choice (shadcn's ToggleGroup, single): the amount chips (¼ · ½ · 1),
 * unit choice and the theme switcher. The chosen one has an ink fill.
 */
export function Segmented({
  className,
  ...props
}: Omit<ComponentProps<"div">, "defaultValue" | "dir"> & {
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <ToggleGroup.Root
      data-slot="segmented"
      type="single"
      className={cn("flex flex-wrap gap-2 max-[375px]:gap-1.5", className)}
      {...props}
    />
  );
}

export function SegmentedItem({ className, ...props }: ComponentProps<typeof ToggleGroup.Item>) {
  return (
    <ToggleGroup.Item
      data-slot="segmented-item"
      className={cn(
        "inline-flex min-h-tap min-w-tap cursor-pointer items-center justify-center border border-line-strong bg-surface px-3.5 max-[375px]:px-2 font-head text-row font-semibold text-text",
        "data-[state=on]:border-text data-[state=on]:bg-text data-[state=on]:text-bg",
        className,
      )}
      {...props}
    />
  );
}
