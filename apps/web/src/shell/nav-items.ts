/** The four top-level sections, in nav order. */
export const NAV_ITEMS = [
  { to: "/food", label: "Food" },
  { to: "/gym", label: "Gym" },
  { to: "/progress", label: "Progress" },
  { to: "/you", label: "You" },
] as const;

export type NavPath = (typeof NAV_ITEMS)[number]["to"];

/** Pages opened from You, which stays marked there. Their addresses don't start with its own. */
const UNDER_YOU = [
  "/profile",
  "/account",
  "/invite",
  "/join",
  "/reminders",
  "/apple-health",
  "/data",
  "/feedback",
  "/privacy",
];

export const isUnder = (to: NavPath, path: string) => to === "/you" && UNDER_YOU.includes(path);
