import { clsx, type ClassValue } from "clsx";
import { createTailwindMerge } from "tailwind-merge";

/** Our type scale (src/styles.css), so `text-body text-muted` keeps both: a size and a colour. */
export const FONT_SIZES = [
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
];

const any = () => true;
const isWidth = (value: string) => /^(\d+|\[[\d.]+px\])$/.test(value);
/** Our own sizes (min-h-tap, min-h-tap-gym) are unknown to the full list, which keeps both. */
const notTap = (value: string) => !value.startsWith("tap");
const isWeight = (value: string) => /^(normal|medium|semibold|bold)$/.test(value);

/**
 * Only the kinds of classes this app overrides. tailwind-merge's own list knows all of
 * Tailwind and is 8 kB of the first download, which slow phones wait for. The unit tests
 * compare every result with that full list (src/test/setup.ts): a class missing here
 * fails them.
 */
const twMerge = createTailwindMerge(() => ({
  cacheSize: 500,
  theme: {},
  classGroups: {
    display: ["block", "inline-block", "inline", "flex", "inline-flex", "grid", "hidden"],
    "grid-cols": [{ "grid-cols": [any] }],
    top: [{ top: [any] }],
    right: [{ right: [any] }],
    bottom: [{ bottom: [any] }],
    left: [{ left: [any] }],
    position: ["static", "fixed", "absolute", "relative", "sticky"],
    wrap: [{ flex: ["wrap", "nowrap"] }],
    direction: [{ flex: ["row", "col", "row-reverse", "col-reverse"] }],
    flex: [{ flex: [any] }],
    grow: ["grow", { grow: [any] }],
    shrink: ["shrink", { shrink: [any] }],
    items: [{ items: [any] }],
    justify: [{ justify: [any] }],
    gap: [{ gap: [any] }],
    "gap-x": [{ "gap-x": [any] }],
    "gap-y": [{ "gap-y": [any] }],
    p: [{ p: [any] }],
    px: [{ px: [any] }],
    py: [{ py: [any] }],
    pt: [{ pt: [any] }],
    pr: [{ pr: [any] }],
    pb: [{ pb: [any] }],
    pl: [{ pl: [any] }],
    m: [{ m: [any] }],
    mx: [{ mx: [any] }],
    my: [{ my: [any] }],
    mt: [{ mt: [any] }],
    mr: [{ mr: [any] }],
    mb: [{ mb: [any] }],
    ml: [{ ml: [any] }],
    size: [{ size: [notTap] }],
    w: [{ w: [notTap] }],
    h: [{ h: [notTap] }],
    "min-w": [{ "min-w": [notTap] }],
    "min-h": [{ "min-h": [notTap] }],
    "max-w": [{ "max-w": [any] }],
    "max-h": [{ "max-h": [any] }],
    "font-size": [{ text: FONT_SIZES }],
    align: [{ text: ["left", "center", "right"] }],
    "text-color": [{ text: [any] }],
    weight: [{ font: [isWeight] }],
    family: [{ font: [any] }],
    tracking: [{ tracking: [any] }],
    leading: [{ leading: [any] }],
    case: ["uppercase", "normal-case"],
    line: ["underline", "no-underline", "line-through"],
    bg: [{ bg: [any] }],
    "border-style": [{ border: ["solid", "dashed", "none"] }],
    "border-width": ["border", { border: [isWidth] }],
    "border-t": [{ "border-t": ["", isWidth] }],
    "border-r": [{ "border-r": ["", isWidth] }],
    "border-b": [{ "border-b": ["", isWidth] }],
    "border-l": [{ "border-l": ["", isWidth] }],
    collapse: ["border-collapse"],
    "border-color": [{ border: [any] }],
    stroke: [{ stroke: [any] }],
    opacity: [{ opacity: [any] }],
  },
  // The left one also replaces the others: p-4 after px-2 leaves only p-4.
  conflictingClassGroups: {
    p: ["px", "py", "pt", "pr", "pb", "pl"],
    px: ["pr", "pl"],
    py: ["pt", "pb"],
    m: ["mx", "my", "mt", "mr", "mb", "ml"],
    mx: ["mr", "ml"],
    my: ["mt", "mb"],
    size: ["w", "h"],
    flex: ["grow", "shrink"],
    gap: ["gap-x", "gap-y"],
    "border-width": ["border-t", "border-r", "border-b", "border-l"],
    "font-size": ["leading"],
  },
  conflictingClassGroupModifiers: {},
  orderSensitiveModifiers: [],
}));

/** shadcn/ui's class helper: joins classes and lets later Tailwind classes win. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
