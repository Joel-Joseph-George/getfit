import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { READY_TEMPLATES } from "./ready-templates.ts";
import { templateProblem } from "./templates.ts";

const file = join(import.meta.dirname, "../../../../data/catalog/parts/exercises.json");
const { exercises } = JSON.parse(readFileSync(file, "utf8")) as {
  exercises: { id: string; equipment: string[] }[];
};
const byId = new Map(exercises.map((e) => [e.id, e]));

describe("ready-made templates", () => {
  it.each(READY_TEMPLATES)("$name can be saved, with exercises from the catalog", (t) => {
    expect(templateProblem(t)).toBeUndefined();
    expect(t.exercises.filter((e) => !byId.has(e.exercise_id))).toEqual([]);
  });

  it("have names that differ", () => {
    expect(new Set(READY_TEMPLATES.map((t) => t.name)).size).toBe(READY_TEMPLATES.length);
  });

  it("need no weights at home", () => {
    const home = READY_TEMPLATES.find((t) => t.name === "At home")!;
    expect([...new Set(home.exercises.flatMap((e) => byId.get(e.exercise_id)!.equipment))]).toEqual(
      ["bodyweight"],
    );
  });
});
