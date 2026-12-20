export type View = "front" | "back";

/** One drawn shape. `muscle` is a catalog muscle id, or null for body outline (head, hands…). */
export interface BodyShape {
  readonly muscle: string | null;
  readonly d: string;
}
