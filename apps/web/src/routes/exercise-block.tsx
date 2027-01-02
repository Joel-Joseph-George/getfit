import { useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Select } from "../components/ui/select.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { type SetType, type WorkoutSet } from "../data/db.ts";
import { nextDraft, suggestNext } from "../data/suggest.ts";
import {
  badges,
  countedSets,
  formatKg,
  formatSet,
  SET_TYPE_NAMES,
  SET_TYPES,
  setTypeOf,
  type LogSetInput,
  type SetChanges,
  type Target,
} from "../data/workouts.ts";
import { cn } from "../lib/utils.ts";
import { PlatesButton, type Plates } from "./plates.tsx";
import { SuggestionLine } from "./suggestion-line.tsx";
import { H2, targetText } from "./workout-common.tsx";

/** One exercise of the workout being logged (#25): its sets, and the row for the next one. */

/** "1" working, grey "W" warm-up, ink letters for the other types. */
function Badge({
  label,
  kind,
  ...props
}: { label: string; kind: SetType } & Omit<ComponentProps<"button">, "type">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex size-tap cursor-pointer items-center justify-center font-head text-row font-bold",
        kind === "W" ? "bg-line text-muted" : kind === "working" ? "text-text" : "bg-text text-bg",
      )}
      {...props}
    >
      {label}
    </button>
  );
}

// Phones narrower than 375 px: less space around the numbers, so "102.5" fits in its box.
const CELL = "px-1 py-1 text-center max-[375px]:px-0.5";
const NUM_INPUT =
  "mx-auto min-h-tap w-full max-w-24 px-2 text-center tabular max-[375px]:px-0.5 max-[375px]:tracking-tight";

export function ExerciseBlock({
  name,
  sets,
  previous,
  target,
  onLog,
  onUpdate,
  onDelete,
  menu,
  inTable = false,
  rest,
  plates,
  note,
}: {
  name: string;
  sets: WorkoutSet[];
  previous: WorkoutSet[];
  /** From the template the workout was started from, if any. */
  target?: Target | undefined;
  /** Resolves to whether the set was saved. */
  onLog: (draft: Omit<LogSetInput, "exercise_id">) => Promise<boolean>;
  onUpdate: (id: string, changes: SetChanges) => void;
  onDelete: (id: string) => void;
  /** Moves it or takes it out: an ExerciseMenu. */
  menu: ReactNode;
  /** Laptops: a group of rows in the workout's one table, instead of a card. */
  inTable?: boolean;
  /** Sets the rest after its sets; left out when there is no resting, in a finished workout. */
  rest?: ReactNode;
  /** For a barbell: says which plates make the next set's weight. */
  plates?: Plates | undefined;
  /** What they noted about the exercise: a NoteText. */
  note?: ReactNode;
}) {
  const suggestion = suggestNext(previous, target);
  const prefill = nextDraft(sets, previous, target?.reps, suggestion);
  const [kg, setKg] = useState(String(prefill.weight_kg ? formatKg(prefill.weight_kg) : ""));
  const [reps, setReps] = useState(prefill.reps !== undefined ? String(prefill.reps) : "");
  const [type, setType] = useState<SetType>(prefill.set_type);
  const [rpe, setRpe] = useState<number>();
  const [editing, setEditing] = useState<WorkoutSet | "draft">();
  const saving = useRef(false);
  const labels = badges([...sets, { set_type: type, is_warmup: type === "W" }]);
  const nextLabel = labels.at(-1)!;
  const repsN = Number(reps);
  const kgN = kg === "" ? 0 : Number(kg);
  const valid =
    reps !== "" && Number.isInteger(repsN) && repsN > 0 && Number.isFinite(kgN) && kgN >= 0;

  async function submit() {
    // A second tap while it saves would log the set twice.
    if (saving.current) return;
    saving.current = true;
    const saved = await onLog({
      weight_kg: kgN,
      reps: repsN,
      set_type: type,
      ...(rpe !== undefined ? { rpe } : {}),
    });
    saving.current = false;
    if (!saved) return;
    // Prefill the next row from what's next last time (or this set).
    const done = { weight_kg: kgN, reps: repsN, set_type: type } as WorkoutSet;
    const next = nextDraft([...sets, done], previous, target?.reps, suggestion);
    setKg(next.weight_kg ? formatKg(next.weight_kg) : "");
    setReps(next.reps !== undefined ? String(next.reps) : "");
    setType(next.set_type);
    setRpe(undefined);
  }

  /** Holding the key down doesn't count twice. */
  const logOnEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.repeat && valid) void submit();
  };

  // Until the first set that counts: after that the rows follow it.
  const suggested = suggestion && countedSets(sets) === 0 && (
    <SuggestionLine
      suggestion={suggestion}
      onUse={
        type === "W"
          ? undefined
          : () => {
              setKg(suggestion.weight_kg ? formatKg(suggestion.weight_kg) : "");
              setReps(String(suggestion.reps));
            }
      }
    />
  );
  const platesButton = plates && <PlatesButton weight_kg={kgN} plates={plates} />;
  const rows = (
    <>
      {sets.map((s, i) => (
        <tr key={s.id} className={cn("border-t border-line", setTypeOf(s) === "W" && "text-muted")}>
          <td className={CELL}>
            <Badge
              label={labels[i]!}
              kind={setTypeOf(s)}
              aria-label={`Edit set ${labels[i]}`}
              onClick={() => setEditing(s)}
            />
          </td>
          <td className={cn(CELL, "text-muted")}>{previous[i] ? formatSet(previous[i]) : "–"}</td>
          <td className={cn(CELL, "tabular font-head text-row-lg font-bold")}>
            {formatKg(s.weight_kg)}
          </td>
          <td className={cn(CELL, "tabular font-head text-row-lg font-bold")}>
            {s.reps}
            {s.rpe !== undefined && (
              <span className="ml-1 text-label font-normal text-muted">@{s.rpe}</span>
            )}
          </td>
          <td className={CELL}>
            <span
              aria-label="Done"
              className="inline-flex size-tap items-center justify-center bg-signal text-on-signal"
            >
              ✓
            </span>
          </td>
        </tr>
      ))}
      <tr className="border-t border-line">
        <td className={CELL}>
          <Badge
            label={nextLabel}
            kind={type}
            aria-label={`Set type for set ${nextLabel}: ${SET_TYPE_NAMES[type]}`}
            onClick={() => setEditing("draft")}
          />
        </td>
        <td className={cn(CELL, "text-muted")}>
          {previous[sets.length] ? formatSet(previous[sets.length]!) : "–"}
        </td>
        <td className={CELL}>
          <Input
            aria-label={`${name} set ${nextLabel} kg`}
            inputMode="decimal"
            value={kg}
            onChange={(e) => setKg(e.target.value)}
            onKeyDown={logOnEnter}
            className={cn(NUM_INPUT, "max-[375px]:min-w-13")}
          />
        </td>
        <td className={CELL}>
          <Input
            aria-label={`${name} set ${nextLabel} reps`}
            inputMode="numeric"
            value={reps}
            onChange={(e) => setReps(e.target.value)}
            onKeyDown={logOnEnter}
            className={NUM_INPUT}
          />
        </td>
        <td className={CELL}>
          {/* Turns yellow once it's done, like the sets above. */}
          <Button
            variant="secondary"
            size="icon"
            aria-label={`Log ${name} set ${nextLabel}`}
            disabled={!valid}
            onClick={() => void submit()}
          >
            ✓
          </Button>
        </td>
      </tr>
    </>
  );
  const sheet = (
    <SetSheet
      key={editing === "draft" ? "draft" : editing?.id}
      open={editing !== undefined}
      onOpenChange={(open) => !open && setEditing(undefined)}
      set={editing === "draft" ? undefined : editing}
      type={editing === "draft" || !editing ? type : setTypeOf(editing)}
      rpe={editing === "draft" || !editing ? rpe : editing.rpe}
      onSave={(changes) => {
        if (editing === "draft") {
          if (changes.set_type) setType(changes.set_type);
          setRpe(changes.rpe);
        } else if (editing) {
          onUpdate(editing.id, changes);
        }
        setEditing(undefined);
      }}
      onDelete={() => {
        if (editing && editing !== "draft") onDelete(editing.id);
        setEditing(undefined);
      }}
    />
  );

  if (inTable)
    return (
      <tbody aria-label={name}>
        <tr className="border-t border-line bg-bg">
          <th scope="rowgroup" colSpan={4} className="px-3 py-2 text-left font-normal">
            <div className="flex items-center justify-between gap-3">
              <h2 className={H2}>{name}</h2>
              {rest}
            </div>
            {target && <p className="m-0 text-secondary text-muted">{targetText(target)}</p>}
            {note}
          </th>
          <td className={CELL}>{menu}</td>
        </tr>
        {suggested && (
          <tr className="border-t border-line">
            <td colSpan={5} className="p-3">
              {suggested}
            </td>
          </tr>
        )}
        {rows}
        {platesButton && (
          <tr>
            <td colSpan={5} className="px-3">
              {platesButton}
            </td>
          </tr>
        )}
        {sheet}
      </tbody>
    );

  return (
    <div className="flex flex-col gap-2 border border-line bg-surface p-3 max-[375px]:px-2">
      <div className="flex items-start justify-between gap-3">
        <h2 className={H2}>{name}</h2>
        <div className="-my-2 flex shrink-0 items-center gap-2">
          {rest}
          {menu}
        </div>
      </div>
      {target && <p className="m-0 text-secondary text-muted">{targetText(target)}</p>}
      {note}
      {suggested}
      <table className="w-full border-collapse">
        <caption className="sr-only">{name} sets</caption>
        <SetsHead />
        <tbody>{rows}</tbody>
      </table>
      {platesButton && <div className="-my-2">{platesButton}</div>}
      {sheet}
    </div>
  );
}

/** The column names, over one exercise's sets or a whole workout's. */
export function SetsHead() {
  return (
    <thead>
      <tr className="text-label uppercase text-muted">
        <th scope="col" className={CELL}>
          Set
        </th>
        <th scope="col" className={cn(CELL, "max-[375px]:tracking-normal")}>
          Previous
        </th>
        <th scope="col" className={CELL}>
          kg
        </th>
        <th scope="col" className={CELL}>
          Reps
        </th>
        <th scope="col" className={CELL}>
          <span className="sr-only">Done</span>
        </th>
      </tr>
    </thead>
  );
}

/** RPE choices: 6–10 in half steps. */
const RPES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

/** Set type, RPE and (for a logged set) kg / reps, with Delete. */
function SetSheet({
  open,
  onOpenChange,
  set,
  type: initialType,
  rpe: initialRpe,
  onSave,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A logged set to edit; undefined for the next (not yet logged) set. */
  set?: WorkoutSet | undefined;
  type: SetType;
  rpe?: number | undefined;
  onSave: (changes: SetChanges) => void;
  onDelete: () => void;
}) {
  const [type, setType] = useState(initialType);
  const [rpe, setRpe] = useState(initialRpe);
  const [kg, setKg] = useState(set ? formatKg(set.weight_kg) : "");
  const [reps, setReps] = useState(set ? String(set.reps) : "");
  const valid =
    !set || (Number.isInteger(Number(reps)) && Number(reps) > 0 && Number(kg) >= 0 && kg !== "");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={set ? "Edit set" : "Next set"}
        footer={
          <div className="flex gap-3">
            {set && (
              <Button variant="secondary" className="flex-1" onClick={onDelete}>
                Delete set
              </Button>
            )}
            <Button
              className="flex-1"
              disabled={!valid}
              onClick={() =>
                onSave({
                  set_type: type,
                  rpe,
                  ...(set ? { weight_kg: Number(kg), reps: Number(reps) } : {}),
                })
              }
            >
              Save
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div>
            <Label id="set-type-label">Set type</Label>
            <Segmented
              aria-labelledby="set-type-label"
              value={type}
              onValueChange={(v) => v && setType(v as SetType)}
            >
              {SET_TYPES.map((t) => (
                <SegmentedItem key={t} value={t} aria-label={SET_TYPE_NAMES[t]}>
                  {t === "working" ? "1" : t}
                </SegmentedItem>
              ))}
            </Segmented>
            <p className="m-0 mt-1 text-secondary text-muted">{SET_TYPE_NAMES[type]}</p>
          </div>
          {set && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="edit-kg">kg</Label>
                <Input
                  id="edit-kg"
                  inputMode="decimal"
                  value={kg}
                  onChange={(e) => setKg(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="edit-reps">Reps</Label>
                <Input
                  id="edit-reps"
                  inputMode="numeric"
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                />
              </div>
            </div>
          )}
          <div>
            <Label htmlFor="set-rpe">RPE (optional)</Label>
            <Select
              id="set-rpe"
              value={rpe ?? ""}
              onChange={(e) => setRpe(e.target.value ? Number(e.target.value) : undefined)}
            >
              <option value="">None</option>
              {RPES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
