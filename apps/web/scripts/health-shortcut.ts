/** What the Apple Health shortcut does (#44). make-health-shortcut.ts signs it. */
import { createHash } from "node:crypto";

export const SEND_TO = "https://gritleaf.getfit-api.workers.dev/api/health-data";

/** In the order they are sent. `field` is the server's name for it; `type` and `unit` are the ones Shortcuts knows. */
const KINDS = [
  { field: "steps", type: "Steps", unit: "count", id: "5B1E0F2A-0001-4C6B-9D3E-6A7C5D2F1101" },
  {
    field: "active_energy",
    type: "Active Calories",
    unit: "kcal",
    id: "5B1E0F2A-0002-4C6B-9D3E-6A7C5D2F1102",
  },
  {
    field: "resting_heart_rate",
    type: "Resting Heart Rate",
    unit: "count/min",
    id: "5B1E0F2A-0004-4C6B-9D3E-6A7C5D2F1104",
  },
  {
    field: "exercise",
    type: "Exercise Time",
    unit: "min",
    id: "5B1E0F2A-0003-4C6B-9D3E-6A7C5D2F1103",
  },
] as const;
type Kind = (typeof KINDS)[number];
const KEY_ID = "5B1E0F2A-0000-4C6B-9D3E-6A7C5D2F1100";
const WATCH_ID = "5B1E0F2A-0006-4C6B-9D3E-6A7C5D2F1106";
const IF_ID = "5B1E0F2A-0007-4C6B-9D3E-6A7C5D2F1107";

/** Text with an action's result in it wherever there's a `HOLE`. */
const HOLE = "\ufffc";
function text(string: string, ...results: object[]) {
  const holes = [...string].flatMap((c, i) => (c === HOLE ? [i] : []));
  const attachmentsByRange = Object.fromEntries(holes.map((at, i) => [`{${at}, 1}`, results[i]]));
  return {
    Value: { string, ...(results.length ? { attachmentsByRange } : {}) },
    WFSerializationType: "WFTextTokenString",
  };
}
const result = (id: string, name: string, ...changes: object[]) => ({
  Type: "ActionOutput",
  OutputUUID: id,
  OutputName: name,
  ...(changes.length ? { Aggrandizements: changes } : {}),
});
const dictionary = (entries: [string, object][]) => ({
  Value: {
    WFDictionaryFieldValueItems: entries.map(([key, value]) => ({
      WFItemType: 0,
      WFKey: text(key),
      WFValue: value,
    })),
  },
  WFSerializationType: "WFDictionaryFieldValue",
});

/** "Find Health Samples" of one kind in the last 7 days, added up (or averaged) by day. */
const find = ({ type, unit, id }: Kind) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.filter.health.quantity",
  WFWorkflowActionParameters: {
    UUID: id,
    WFHKSampleFilteringGroupBy: "Day",
    WFHKSampleFilteringUnit: unit,
    WFContentItemFilter: {
      WFSerializationType: "WFContentPredicateTableTemplate",
      Value: {
        WFActionParameterFilterPrefix: 1,
        WFContentPredicateBoundedDate: false,
        WFActionParameterFilterTemplates: [
          {
            Property: "Type",
            Operator: 4, // is
            Values: {
              Enumeration: { Value: type, WFSerializationType: "WFStringSubstitutableState" },
            },
            Removable: false,
            Bounded: true,
          },
          {
            Property: "Start Date",
            Operator: 1001, // is in the last
            Values: { Number: "7", Unit: 16 }, // days
            Removable: false,
            Bounded: true,
          },
        ],
      },
    },
  },
});

/** The days as `2026-12-30`, then their values. */
const days = (id: string) =>
  text(
    `${HOLE} | ${HOLE}`,
    result(
      id,
      "Health Samples",
      { Type: "WFPropertyVariableAggrandizement", PropertyName: "Start Date" },
      {
        Type: "WFDateFormatVariableAggrandizement",
        WFDateFormatStyle: "ISO 8601",
        WFISO8601IncludeTime: false,
      },
    ),
    result(id, "Health Samples"),
  );

const ask = (id: string, answer = "") => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.gettext",
  WFWorkflowActionParameters: { UUID: id, WFTextActionText: answer },
});
/** The answer to a question becomes the text of the action with this index. */
const question = (ActionIndex: number, Text: string, DefaultValue = "") => ({
  ActionIndex,
  Category: "Parameter",
  ParameterKey: "WFTextActionText",
  Text,
  DefaultValue,
});

/** "Get Contents of URL": posts one kind with the key. */
const send = ({ field, id }: Kind) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.downloadurl",
  WFWorkflowActionParameters: {
    // Fixed, because iPhone remembers "Always Allow" by it.
    UUID: id.replace("-4C6B-", "-4C6C-"),
    WFURL: SEND_TO,
    WFHTTPMethod: "POST",
    ShowHeaders: true,
    WFHTTPHeaders: dictionary([["Authorization", text(HOLE, result(KEY_ID, "Text"))]]),
    WFHTTPBodyType: "JSON",
    WFJSONValues: dictionary([[field, days(id)]]),
  },
});

/** "If" and "End If" are two actions with the same group. */
const ifPart = (WFControlFlowMode: 0 | 2, more = {}) => ({
  WFWorkflowActionIdentifier: "is.workflow.actions.conditional",
  WFWorkflowActionParameters: { GroupingIdentifier: IF_ID, WFControlFlowMode, ...more },
});

/**
 * Runs by itself every day at this hour. An iPhone's Health data can't be read while it's
 * locked, so there are two chances a day; each run sends the whole week again anyway.
 * Before iOS 27 a shortcut can't bring this along, and the person sets it up by hand.
 */
const daily = (hour: number, WFTriggerUUID: string) => ({
  WFTriggerIdentifier: "WFTimeOfDayTrigger",
  WFTriggerUUID,
  WFTriggerMinimumClientVersion: "5114",
  WFTriggerSerializedParameters: { WFTimeComponents: { hour, minute: 0 } },
});

const [STEPS, ...FROM_WATCH] = KINDS;

export const healthShortcut = () => ({
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: "900",
  WFWorkflowClientVersion: "2607.0.2",
  WFWorkflowIcon: { WFWorkflowIconStartColor: 4274264319, WFWorkflowIconGlyphNumber: 61440 },
  WFWorkflowInputContentItemClasses: [],
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowHasOutputFallback: false,
  WFWorkflowHasShortcutInputVariables: false,
  WFWorkflowTypes: [],
  WFQuickActionSurfaces: [],
  WFWorkflowTriggers: [
    daily(13, "5B1E0F2A-0008-4C6B-9D3E-6A7C5D2F1108"),
    daily(21, "5B1E0F2A-0009-4C6B-9D3E-6A7C5D2F1109"),
  ],
  WFWorkflowImportQuestions: [
    question(0, "Paste your key from Gritleaf."),
    question(1, "Do you wear an Apple Watch? Write yes or no.", "yes"),
  ],
  // A kind without any data this week stops the shortcut. So each is sent before the next is
  // looked up: first steps, which every iPhone counts, then the rest for Watch wearers, with
  // exercise last, since a quiet week may have none.
  WFWorkflowActions: [
    ask(KEY_ID),
    // The question's own "yes" isn't saved unless the person edits it.
    ask(WATCH_ID, "yes"),
    find(STEPS),
    send(STEPS),
    ifPart(0, {
      WFInput: {
        Type: "Variable",
        Variable: {
          Value: result(WATCH_ID, "Text"),
          WFSerializationType: "WFTextTokenAttachment",
        },
      },
      WFCondition: 99, // contains
      WFConditionalActionString: "y",
    }),
    ...FROM_WATCH.flatMap((kind) => [find(kind), send(kind)]),
    ifPart(2),
    // Without it, iPhone asks whether the server's answer may be the shortcut's output.
    { WFWorkflowActionIdentifier: "is.workflow.actions.nothing", WFWorkflowActionParameters: {} },
  ],
});

export const fingerprint = () =>
  createHash("sha256").update(JSON.stringify(healthShortcut())).digest("hex");
