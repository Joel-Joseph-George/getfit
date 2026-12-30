import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { fingerprint, healthShortcut, SEND_TO } from "./health-shortcut.ts";

const { WFWorkflowActions: actions, WFWorkflowImportQuestions: questions } = healthShortcut();
const name = (action: (typeof actions)[number]) => action.WFWorkflowActionIdentifier;
const uuids = actions.map((a) => (a.WFWorkflowActionParameters as { UUID?: string }).UUID);

it("was signed again after its last change", () => {
  // If this fails: `pnpm --filter @getfit/web health-shortcut` on a Mac.
  const signed = readFileSync(join(import.meta.dirname, "health-shortcut.signed"), "utf8");
  expect(signed.trim()).toBe(fingerprint());
  expect(existsSync(join(import.meta.dirname, "../public/Gritleaf Health.shortcut"))).toBe(true);
});

it("sends each kind before it looks up the next", () => {
  expect(actions.map((a) => name(a).split(".").at(-1))).toEqual([
    ...["gettext", "gettext", "quantity", "downloadurl", "conditional"],
    ...["quantity", "downloadurl", "quantity", "downloadurl", "quantity", "downloadurl"],
    ...["conditional", "nothing"],
  ]);
});

it("only uses results of steps before, and sends the fields the server knows", () => {
  const fields: string[] = [];
  actions.forEach((action, i) => {
    const text = JSON.stringify(action);
    for (const [, id] of text.matchAll(/"OutputUUID":"([^"]+)"/g))
      expect(uuids.slice(0, i)).toContain(id);
    if (!name(action).endsWith("downloadurl")) return;
    expect(text).toContain(SEND_TO);
    fields.push(/"WFJSONValues".*?"string":"(\w+)"/.exec(text)![1]!);
  });
  // `Sent` in crates/core/src/health.rs.
  expect(fields).toEqual(["steps", "active_energy", "resting_heart_rate", "exercise"]);
  const known = uuids.filter(Boolean);
  expect(new Set(known).size).toBe(known.length);
});

it("asks for the key and never has one in it", () => {
  expect(questions[0]).toMatchObject({ ActionIndex: 0, ParameterKey: "WFTextActionText" });
  expect(actions[0]!.WFWorkflowActionParameters).toMatchObject({ WFTextActionText: "" });
});
