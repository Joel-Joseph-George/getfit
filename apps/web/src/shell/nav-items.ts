/** The four top-level sections, in nav order. */
export const NAV_ITEMS = [
  { to: "/food", label: "Food" },
  { to: "/gym", label: "Gym" },
  { to: "/progress", label: "Progress" },
  { to: "/friends", label: "Friends" },
] as const;

export type NavPath = (typeof NAV_ITEMS)[number]["to"];
