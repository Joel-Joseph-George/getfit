import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge our custom type scale, so `text-body text-muted` keeps both
// (one is a size, the other a colour) instead of dropping the first.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "label",
            "secondary",
            "body",
            "body-lg",
            "row",
            "row-lg",
            "card-title",
            "card-title-lg",
            "title",
            "title-lg",
            "ring-value",
            "hero",
            "hero-lg",
          ],
        },
      ],
    },
  },
});

/** shadcn/ui's class helper: joins classes and lets later Tailwind classes win. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
