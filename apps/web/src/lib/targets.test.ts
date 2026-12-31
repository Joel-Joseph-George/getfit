import { describe, expect, it } from "vitest";
import {
  ageOn,
  bmr,
  slotGoalsFor,
  starterSlotGoals,
  suggestTargets,
  type Basics,
} from "./targets.ts";

const today = new Date(2026, 11, 21);
const man: Basics = {
  sex: "male",
  birth_date: "1996-06-15",
  height_cm: 175,
  weight_kg: 70,
  activity: "active",
  goal: "maintain",
};

describe("ageOn", () => {
  it("counts whole years, turning on the birthday", () => {
    expect(ageOn("2000-12-21", today)).toBe(26);
    expect(ageOn("2000-12-22", today)).toBe(25);
    expect(ageOn("2000-01-01", today)).toBe(26);
    expect(ageOn("2000-12-31", new Date(2026, 0, 1))).toBe(25);
  });
});

describe("bmr (Mifflin-St Jeor)", () => {
  it("applies the per-sex constant", () => {
    expect(bmr("male", 70, 175, 30)).toBe(1648.75);
    expect(bmr("female", 60, 165, 30)).toBe(1320.25);
    expect(bmr("other", 60, 165, 30)).toBe(1403.25);
  });
});

describe("suggestTargets", () => {
  it("maintains at BMR × PAL with protein, fat, carbs and fibre", () => {
    // 1648.75 × 1.76 = 2901.8 → 2,900.
    expect(suggestTargets(man, today)).toEqual({
      kcal: 2900,
      protein_g: 112,
      carbs_g: 431,
      fat_g: 81,
      fibre_g: 41,
    });
  });

  it("takes 500 kcal off to lose and adds 10% to gain", () => {
    expect(suggestTargets({ ...man, goal: "lose" }, today)).toEqual({
      kcal: 2400,
      protein_g: 112,
      carbs_g: 337,
      fat_g: 67,
      fibre_g: 34,
    });
    expect(suggestTargets({ ...man, goal: "gain" }, today).kcal).toBe(3190);
  });

  it("uses the activity level", () => {
    const woman: Basics = {
      ...man,
      sex: "female",
      weight_kg: 60,
      height_cm: 165,
      activity: "sedentary",
    };
    expect(suggestTargets(woman, today).kcal).toBe(2020);
    expect(suggestTargets({ ...woman, activity: "vigorous" }, today).kcal).toBe(2970);
  });

  it("never goes below resting needs", () => {
    const small: Basics = {
      sex: "female",
      birth_date: "1966-01-01",
      height_cm: 150,
      weight_kg: 45,
      activity: "sedentary",
      goal: "lose",
    };
    // BMR 926.5; 926.5 × 1.53 − 500 = 917.5 is below it.
    expect(suggestTargets(small, today).kcal).toBe(930);
  });

  it("never suggests negative carbs", () => {
    const heavy: Basics = {
      ...man,
      weight_kg: 300,
      height_cm: 100,
      goal: "lose",
      activity: "sedentary",
    };
    expect(suggestTargets(heavy, today).carbs_g).toBeGreaterThanOrEqual(0);
  });
});

describe("starterSlotGoals", () => {
  const total = (kcal: number) => starterSlotGoals(kcal).reduce((a, s) => a + s.kcal, 0);

  it("splits 25/10/30/10/25", () => {
    expect(starterSlotGoals(2000)).toEqual([
      { name: "Breakfast", kcal: 500 },
      { name: "Mid-morning snack", kcal: 200 },
      { name: "Lunch", kcal: 600 },
      { name: "Evening snack", kcal: 200 },
      { name: "Dinner", kcal: 500 },
    ]);
  });

  it("always adds up to the day goal", () => {
    expect(starterSlotGoals(2900).map((s) => s.kcal)).toEqual([730, 290, 870, 290, 720]);
    expect(starterSlotGoals(1925).map((s) => s.kcal)).toEqual([480, 190, 585, 190, 480]);
    for (const kcal of [800, 1234, 1999, 2401, 3190]) expect(total(kcal)).toBe(kcal);
  });
});

describe("slotGoalsFor", () => {
  const mine = [
    { name: "Brunch", kcal: 655 },
    { name: "Snack", kcal: 10 },
    { name: "Dinner", kcal: 1335 },
  ];

  it("gives the starter slots to someone without any", () => {
    expect(slotGoalsFor(2000, undefined)).toEqual(starterSlotGoals(2000));
    expect(slotGoalsFor(2000, [])).toEqual(starterSlotGoals(2000));
  });

  it("leaves slots alone when the day goal didn't change", () => {
    expect(slotGoalsFor(2000, mine)).toEqual(mine);
  });

  it("keeps each slot's share of a new day goal, and never drops one to nothing", () => {
    for (const day of [800, 1003, 1999, 2500, 10000]) {
      const slots = slotGoalsFor(day, mine);
      expect(slots.map((s) => s.name)).toEqual(["Brunch", "Snack", "Dinner"]);
      expect(slots.reduce((a, s) => a + s.kcal, 0)).toBe(day);
      expect(Math.min(...slots.map((s) => s.kcal))).toBeGreaterThanOrEqual(10);
      expect(Math.abs(slots[0]!.kcal - (day * 655) / 2000)).toBeLessThan(20);
    }
  });

  it("splits starter slots nobody changed afresh, without rounding drift", () => {
    expect(slotGoalsFor(2000, starterSlotGoals(1740))).toEqual(starterSlotGoals(2000));
    // One rename makes them the user's own.
    const own = starterSlotGoals(1740).map((s, i) => (i === 0 ? { ...s, name: "Brunch" } : s));
    expect(slotGoalsFor(2000, own)[0]!.name).toBe("Brunch");
  });

  it("shares evenly when no slot has a goal", () => {
    const empty = [
      { name: "A", kcal: 0 },
      { name: "B", kcal: 0 },
    ];
    expect(slotGoalsFor(1000, empty).map((s) => s.kcal)).toEqual([500, 500]);
  });
});
