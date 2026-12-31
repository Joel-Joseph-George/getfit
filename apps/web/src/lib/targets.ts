/**
 * Calorie and macro targets from a person's basics (#23). Pure functions, so
 * every number here is unit-tested. Each constant cites where it comes from:
 * never change one without a published source.
 */

export type Sex = "male" | "female" | "other";
export type Activity = "sedentary" | "active" | "vigorous";
export type Goal = "lose" | "maintain" | "gain";

export interface Basics {
  sex: Sex;
  /** YYYY-MM-DD. */
  birth_date: string;
  height_cm: number;
  weight_kg: number;
  activity: Activity;
  goal: Goal;
}

export interface Targets {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
}

/**
 * Mifflin-St Jeor resting energy expenditure (kcal/day):
 * 10 × kg + 6.25 × cm − 5 × age + 5 (men) or − 161 (women).
 * Source: Mifflin MD, St Jeor ST, et al. "A new predictive equation for resting
 * energy expenditure in healthy individuals." Am J Clin Nutr 1990;51(2):241–247.
 * The paper only has the two sexes; for "other" we use the midpoint of the two
 * constants (−78), an app decision listed in the #23 PR.
 */
const SEX_CONSTANT: Record<Sex, number> = { male: 5, female: -161, other: -78 };

export function bmr(sex: Sex, weightKg: number, heightCm: number, ageYears: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + SEX_CONSTANT[sex];
}

/**
 * Physical activity level (PAL = total energy ÷ BMR). Example values for the
 * three lifestyle bands (sedentary or light 1.40–1.69, active 1.70–1.99,
 * vigorous 2.00–2.40) from FAO/WHO/UNU, "Human energy requirements", Food and
 * Nutrition Technical Report Series 1, Rome 2004, chapter 5 (adults).
 */
export const PAL: Record<Activity, number> = { sedentary: 1.53, active: 1.76, vigorous: 2.25 };

/**
 * Losing: a 500 kcal/day deficit, the low end of the 500–1,000 kcal/day
 * reduction in NHLBI, "Clinical Guidelines on the Identification, Evaluation,
 * and Treatment of Overweight and Obesity in Adults", NIH pub. 98-4083, 1998.
 * Gaining: a 10% surplus, the low end of the ~10–20% surplus in Iraki J, et al.
 * "Nutrition Recommendations for Bodybuilders in the Off-Season: A Narrative
 * Review." Sports (Basel) 2019;7(7):154.
 */
const LOSE_DEFICIT_KCAL = 500;
const GAIN_SURPLUS = 0.1;

/**
 * Protein 1.6 g per kg body weight per day: the breakpoint in Morton RW, et al.
 * "A systematic review, meta-analysis and meta-regression of the effect of
 * protein supplementation on resistance training-induced gains in muscle mass
 * and strength in healthy adults." Br J Sports Med 2018;52(6):376–384.
 */
const PROTEIN_G_PER_KG = 1.6;

/**
 * Fat 25% of energy, inside the adult range of 20–35% (AMDR); fibre 14 g per
 * 1,000 kcal (Adequate Intake). Source: Institute of Medicine, "Dietary
 * Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids,
 * Cholesterol, Protein, and Amino Acids", National Academies Press, 2005.
 */
const FAT_SHARE = 0.25;
const FIBRE_G_PER_1000_KCAL = 14;

/** Atwater general factors: 4 kcal/g protein and carbohydrate, 9 kcal/g fat. */
const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 };

/** Exact conversions (international yard and pound agreement, 1959). */
export const CM_PER_INCH = 2.54;
export const KG_PER_LB = 0.45359237;

/** Whole years between a YYYY-MM-DD birth date and `today`. */
export function ageOn(birthDate: string, today: Date): number {
  const [y, m, d] = birthDate.split("-").map(Number) as [number, number, number];
  let age = today.getFullYear() - y;
  const month = today.getMonth() + 1;
  if (month < m || (month === m && today.getDate() < d)) age -= 1;
  return age;
}

const round10 = (n: number) => Math.round(n / 10) * 10;

/** Suggested daily targets. kcal is rounded to 10, grams to whole grams. */
export function suggestTargets(basics: Basics, today: Date): Targets {
  const rest = bmr(basics.sex, basics.weight_kg, basics.height_cm, ageOn(basics.birth_date, today));
  const tdee = rest * PAL[basics.activity];
  const goalKcal =
    basics.goal === "lose"
      ? tdee - LOSE_DEFICIT_KCAL
      : basics.goal === "gain"
        ? tdee * (1 + GAIN_SURPLUS)
        : tdee;
  // Never suggest eating below resting needs (app decision, see the #23 PR).
  const kcal = round10(Math.max(goalKcal, rest));
  const protein_g = Math.round(basics.weight_kg * PROTEIN_G_PER_KG);
  const fat_g = Math.round((kcal * FAT_SHARE) / KCAL_PER_G.fat);
  const carbKcal = kcal - protein_g * KCAL_PER_G.protein - fat_g * KCAL_PER_G.fat;
  const carbs_g = Math.max(0, Math.round(carbKcal / KCAL_PER_G.carbs));
  const fibre_g = Math.round((kcal / 1000) * FIBRE_G_PER_1000_KCAL);
  return { kcal, protein_g, carbs_g, fat_g, fibre_g };
}

/** Starter meal slots and their share of the day (docs/design/README.md, rule 2). */
export const STARTER_SLOTS = [
  { name: "Breakfast", share: 25 },
  { name: "Mid-morning snack", share: 10 },
  { name: "Lunch", share: 30 },
  { name: "Evening snack", share: 10 },
  { name: "Dinner", share: 25 },
] as const;

export interface SlotGoal {
  name: string;
  kcal: number;
}

/** The least a meal can be given: a goal of 0 couldn't be shown as a bar. */
export const MIN_SLOT_KCAL = 10;

/**
 * Splits the day goal by weight, in steps of 10 kcal. Slot goals must add up to
 * the day goal (rule 1), so leftover steps go to the slots that lost most to
 * rounding (largest remainder), and any odd 1–9 kcal to the largest slot.
 */
function splitKcal(dayKcal: number, weights: readonly number[]): number[] {
  const steps = Math.floor(dayKcal / 10);
  const all = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (steps * w) / all);
  // Never less than one step, even for a tiny meal in a much smaller day.
  const base = exact.map((e) => Math.max(1, Math.floor(e)));
  const largest = weights.indexOf(Math.max(...weights));
  const left = steps - base.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, rem: e - Math.floor(e) }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order.slice(0, Math.max(0, left))) base[i]! += 1;
  base[largest]! += Math.min(0, left);
  return base.map((b, i) => b * 10 + (i === largest ? dayKcal - steps * 10 : 0));
}

/** The five starter slots with their share of the day goal. */
export function starterSlotGoals(dayKcal: number): SlotGoal[] {
  const kcal = splitKcal(
    dayKcal,
    STARTER_SLOTS.map((s) => s.share),
  );
  return STARTER_SLOTS.map((s, i) => ({ name: s.name, kcal: kcal[i]! }));
}

/** The user's own slots for a new day goal: each keeps its share of the day. */
export function slotGoalsFor(dayKcal: number, slots: readonly SlotGoal[] | undefined): SlotGoal[] {
  if (!slots?.length) return starterSlotGoals(dayKcal);
  const weights = slots.map((s) => s.kcal);
  const total = weights.reduce((a, b) => a + b, 0);
  if (total === dayKcal) return [...slots];
  // Starter slots nobody changed are split afresh: scaling numbers that were already
  // rounded would drift, 190 for a snack where a new user gets 200.
  const starter = starterSlotGoals(total);
  const untouched =
    slots.length === starter.length &&
    slots.every((s, i) => s.name === starter[i]!.name && s.kcal === starter[i]!.kcal);
  if (untouched) return starterSlotGoals(dayKcal);
  const kcal = splitKcal(dayKcal, total > 0 ? weights : weights.map(() => 1));
  return slots.map((s, i) => ({ name: s.name, kcal: kcal[i]! }));
}
