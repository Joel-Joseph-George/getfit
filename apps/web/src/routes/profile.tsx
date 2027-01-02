import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Input, Label, SectionLabel } from "../components/ui/input.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { getDb, type GritleafDB, type MacroTargets, type Profile } from "../data/db.ts";
import { saveMeals, type EditedMeal } from "../data/meals.ts";
import { createRepo } from "../data/repo.ts";
import { isoDate } from "../lib/dates.ts";
import {
  CM_PER_INCH,
  KG_PER_LB,
  ageOn,
  slotGoalsFor,
  suggestTargets,
  type Activity,
  type Basics,
  type Goal,
  type Sex,
} from "../lib/targets.ts";
import { MealsEditor } from "./meals-editor.tsx";
import { SettingsTitle } from "./settings-title.tsx";

/**
 * Profile and targets (#23). A new user fills in their basics once and gets
 * suggested calorie and macro targets plus the five starter meal slots; later
 * they can change the basics or type their own targets.
 */

type Units = "metric" | "imperial";

/** What the basics form holds: strings, as typed. */
interface Draft {
  units: Units;
  sex: Sex | "";
  birth_date: string;
  height_cm: string;
  height_ft: string;
  height_in: string;
  weight: string;
  activity: Activity | "";
  goal: Goal | "";
}

const ACTIVITY: { value: Activity; label: string; hint: string }[] = [
  { value: "sedentary", label: "Light", hint: "Desk job, little exercise" },
  { value: "active", label: "Active", hint: "On your feet, or training most days" },
  { value: "vigorous", label: "Very active", hint: "Hard physical work or daily hard training" },
];
const GOALS: { value: Goal; label: string }[] = [
  { value: "lose", label: "Lose weight" },
  { value: "maintain", label: "Maintain" },
  { value: "gain", label: "Gain weight" },
];
const SEXES: { value: Sex; label: string }[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
];

const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);

/** Turns the form into basics, or says what to fix. Ranges are app limits. */
export function parseBasics(draft: Draft, today: Date): Basics | string {
  if (!draft.sex) return "Choose your sex.";
  if (!draft.birth_date) return "Enter your birth date.";
  const age = ageOn(draft.birth_date, today);
  // The targets' sources (Mifflin-St Jeor, IOM ranges) are for adults.
  if (!(age >= 18 && age <= 100)) return "Gritleaf's targets are for adults aged 18 to 100.";
  const height_cm =
    draft.units === "metric"
      ? Number(draft.height_cm)
      : (Number(draft.height_ft) * 12 + Number(draft.height_in || 0)) * CM_PER_INCH;
  if (!(height_cm >= 100 && height_cm <= 250)) return "Enter a height between 100 and 250 cm.";
  const weight_kg = Number(draft.weight) * (draft.units === "metric" ? 1 : KG_PER_LB);
  if (!(weight_kg >= 30 && weight_kg <= 300)) return "Enter a weight between 30 and 300 kg.";
  if (!draft.activity) return "Choose how active you are.";
  if (!draft.goal) return "Choose a goal.";
  return {
    sex: draft.sex,
    birth_date: draft.birth_date,
    height_cm: Math.round(height_cm * 10) / 10,
    weight_kg: Math.round(weight_kg * 10) / 10,
    activity: draft.activity,
    goal: draft.goal,
  };
}

/** Height and weight fields in the chosen units. */
function measures(units: Units, cm: number | undefined, kg: number | undefined) {
  const inches = cm === undefined ? undefined : Math.round(cm / CM_PER_INCH);
  return {
    height_cm: cm === undefined ? "" : oneDecimal(cm),
    height_ft: inches === undefined ? "" : String(Math.floor(inches / 12)),
    height_in: inches === undefined ? "" : String(inches % 12),
    weight: kg === undefined ? "" : oneDecimal(units === "metric" ? kg : kg / KG_PER_LB),
  };
}

function draftFrom(profile: Profile | undefined, weightKg: number | undefined): Draft {
  const units = profile?.units ?? "metric";
  return {
    units,
    sex: profile?.sex ?? "",
    birth_date: profile?.birth_date ?? "",
    ...measures(units, profile?.height_cm, weightKg),
    activity: (profile?.activity_level as Activity | undefined) ?? "",
    goal: (profile?.goal as Goal | undefined) ?? "",
  };
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | "";
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-1.5 p-0 text-secondary text-muted">{label}</legend>
      <Segmented aria-label={label} value={value} onValueChange={(v) => v && onChange(v as T)}>
        {options.map((o) => (
          <SegmentedItem key={o.value} value={o.value}>
            {o.label}
          </SegmentedItem>
        ))}
      </Segmented>
    </fieldset>
  );
}

function NumberField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  step?: string;
}) {
  return (
    <div className="min-w-24 flex-1">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Input
        id={props.id}
        type="number"
        inputMode="decimal"
        min="0"
        step={props.step ?? "any"}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </div>
  );
}

function BasicsForm({
  initial,
  isNew,
  today,
  onSave,
  onCancel,
}: {
  initial: Draft;
  isNew: boolean;
  today: Date;
  onSave: (basics: Basics, units: Units) => Promise<void>;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState("");
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const metric = draft.units === "metric";

  function switchUnits(units: Units) {
    // Convert what's typed so switching units never loses it.
    const cm = metric
      ? Number(draft.height_cm)
      : (Number(draft.height_ft) * 12 + Number(draft.height_in || 0)) * CM_PER_INCH;
    const kg = Number(draft.weight) * (metric ? 1 : KG_PER_LB);
    setDraft({
      ...draft,
      units,
      ...measures(units, cm > 0 ? cm : undefined, kg > 0 ? kg : undefined),
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const basics = parseBasics(draft, today);
    if (typeof basics === "string") return setError(basics);
    setError("");
    await onSave(basics, draft.units);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>About you</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
          <Choice
            label="Units"
            value={draft.units}
            options={[
              { value: "metric", label: "kg · cm" },
              { value: "imperial", label: "lb · ft" },
            ]}
            onChange={switchUnits}
          />
          <Choice label="Sex" value={draft.sex} options={SEXES} onChange={(v) => set("sex", v)} />
          <div>
            <Label htmlFor="birth-date">Birth date</Label>
            <Input
              id="birth-date"
              type="date"
              max={isoDate(today)}
              value={draft.birth_date}
              onChange={(e) => set("birth_date", e.target.value)}
            />
          </div>
          <div className="flex gap-3">
            {metric ? (
              <NumberField
                id="height-cm"
                label="Height (cm)"
                value={draft.height_cm}
                onChange={(v) => set("height_cm", v)}
              />
            ) : (
              <>
                <NumberField
                  id="height-ft"
                  label="Height (ft)"
                  step="1"
                  value={draft.height_ft}
                  onChange={(v) => set("height_ft", v)}
                />
                <NumberField
                  id="height-in"
                  label="Height (in)"
                  value={draft.height_in}
                  onChange={(v) => set("height_in", v)}
                />
              </>
            )}
            <NumberField
              id="weight"
              label={metric ? "Weight (kg)" : "Weight (lb)"}
              value={draft.weight}
              onChange={(v) => set("weight", v)}
            />
          </div>
          <div>
            <Choice
              label="How active are you?"
              value={draft.activity}
              options={ACTIVITY}
              onChange={(v) => set("activity", v)}
            />
            <p className="muted m-0 mt-1.5 text-secondary" data-testid="activity-hint">
              {ACTIVITY.find((a) => a.value === draft.activity)?.hint ?? "Pick the closest."}
            </p>
          </div>
          <Choice
            label="Goal"
            value={draft.goal}
            options={GOALS}
            onChange={(v) => set("goal", v)}
          />
          {error && (
            <p className="m-0 font-semibold" role="alert">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit">{isNew ? "Get my targets" : "Save"}</Button>
            {onCancel && (
              <Button type="button" variant="secondary" onClick={onCancel}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

const TARGET_FIELDS: { key: keyof MacroTargets; label: string; unit: string }[] = [
  { key: "kcal", label: "Calories", unit: "kcal" },
  { key: "protein_g", label: "Protein", unit: "g" },
  { key: "carbs_g", label: "Carbs", unit: "g" },
  { key: "fat_g", label: "Fat", unit: "g" },
  { key: "fibre_g", label: "Fibre", unit: "g" },
];

function TargetsEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: MacroTargets;
  onSave: (t: MacroTargets) => Promise<void>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState(
    Object.fromEntries(TARGET_FIELDS.map((f) => [f.key, String(initial[f.key] ?? "")])),
  );
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const nums = Object.fromEntries(
      TARGET_FIELDS.map((f) => [f.key, Math.round(Number(values[f.key]))]),
    ) as Required<MacroTargets>;
    // App limits: a day goal from 800 kcal, grams never negative.
    if (!(nums.kcal >= 800 && nums.kcal <= 10000)) return setError("Calories: 800 to 10,000.");
    if (TARGET_FIELDS.some((f) => !(nums[f.key] >= 0))) return setError("Grams can't be negative.");
    await onSave(nums);
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3" noValidate>
      <div className="grid grid-cols-2 gap-3">
        {TARGET_FIELDS.map((f) => (
          <NumberField
            key={f.key}
            id={`target-${f.key}`}
            label={`${f.label} (${f.unit})`}
            step="1"
            value={values[f.key] ?? ""}
            onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))}
          />
        ))}
      </div>
      {error && (
        <p className="m-0 font-semibold" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Save targets</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex justify-between border-b border-line py-2">
      <span>{label}</span>
      <span className="font-head font-semibold">{children}</span>
    </li>
  );
}

const NOT_SAVED = "Your profile wasn't saved. Try again.";

export function ProfilePage({
  db = getDb(),
  now = () => new Date(),
}: {
  db?: GritleafDB;
  now?: () => Date;
}) {
  const profiles = useMemo(() => createRepo(db, "profile"), [db]);
  const weights = useMemo(() => createRepo(db, "weight_entry"), [db]);
  const [today] = useState(now);
  const [loaded, setLoaded] = useState(false);
  const { run, error, busy } = useAction();
  const [profile, setProfile] = useState<Profile>();
  const [weightKg, setWeightKg] = useState<number>();
  const [mode, setMode] = useState<"view" | "basics" | "targets" | "meals">("view");

  const refresh = useCallback(async () => {
    const [p] = await profiles.list();
    const latest = (await weights.list()).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
    setProfile(p);
    setWeightKg(latest?.weight_kg);
    setLoaded(true);
  }, [profiles, weights]);
  useEffect(() => {
    void run(refresh, "Couldn't load your profile. Reload to try again.");
  }, [refresh, run]);

  async function saveBasics(basics: Basics, units: Units) {
    const suggested = suggestTargets(basics, today);
    const keepOwn = profile?.targets_custom && profile.macro_targets;
    const macro_targets = keepOwn ? profile.macro_targets! : suggested;
    const fields = {
      sex: basics.sex,
      birth_date: basics.birth_date,
      height_cm: basics.height_cm,
      activity_level: basics.activity,
      goal: basics.goal,
      units,
      macro_targets,
      targets_custom: Boolean(keepOwn),
      // Slot goals must add up to the day goal (docs/design/README.md, rule 1).
      // The user's own meals stay, each with its share of a new day goal.
      meal_slots: slotGoalsFor(macro_targets.kcal, profile?.meal_slots),
    };
    await run(async () => {
      if (profile) await profiles.update(profile.id, fields);
      else await profiles.add(fields);
      // Weight lives in the weight log, so a changed weight is a new entry for today.
      if (basics.weight_kg !== weightKg) {
        await weights.add({ date: isoDate(today), weight_kg: basics.weight_kg });
      }
      setMode("view");
      await refresh();
    }, NOT_SAVED);
  }

  async function saveTargets(macro_targets: MacroTargets, custom: boolean) {
    if (!profile) return;
    await run(async () => {
      await profiles.update(profile.id, {
        macro_targets,
        targets_custom: custom,
        meal_slots: slotGoalsFor(macro_targets.kcal, profile.meal_slots),
      });
      setMode("view");
      await refresh();
    }, NOT_SAVED);
  }

  async function changeMeals(meals: EditedMeal[], dayKcal: number) {
    if (!profile) return;
    await run(async () => {
      await saveMeals(db, profile, meals, dayKcal);
      setMode("view");
      await refresh();
    }, "Your meals weren't saved. Try again.");
  }

  const basics: Basics | undefined =
    profile?.sex && profile.birth_date && profile.height_cm && weightKg
      ? {
          sex: profile.sex,
          birth_date: profile.birth_date,
          height_cm: profile.height_cm,
          weight_kg: weightKg,
          activity: profile.activity_level as Activity,
          goal: profile.goal as Goal,
        }
      : undefined;
  const targets = profile?.macro_targets;
  const isNew = !profile || !targets;

  return (
    <section className="page" aria-labelledby="page-title">
      <SettingsTitle>{isNew ? "Set up your targets" : "Profile and targets"}</SettingsTitle>
      <ErrorText>{error}</ErrorText>
      {loaded && (
        <div className="flex max-w-xl flex-col gap-4">
          {(isNew || mode === "basics") && (
            <>
              {isNew && (
                <p className="m-0">
                  A few basics give you a daily calorie and macro target. You can change them any
                  time.
                </p>
              )}
              <BasicsForm
                initial={draftFrom(profile, weightKg)}
                isNew={isNew}
                today={today}
                onSave={saveBasics}
                {...(isNew ? {} : { onCancel: () => setMode("view") })}
              />
            </>
          )}
          {!isNew && (mode === "view" || mode === "targets") && (
            <Card>
              <CardHeader>
                <CardTitle>Daily targets</CardTitle>
              </CardHeader>
              <CardContent>
                <SectionLabel data-testid="targets-source">
                  {profile.targets_custom ? "Your own targets" : "Suggested from your basics"}
                </SectionLabel>
                {mode === "targets" ? (
                  <div className="mt-3">
                    <TargetsEditor
                      initial={targets}
                      onSave={(t) => saveTargets(t, true)}
                      onCancel={() => setMode("view")}
                    />
                  </div>
                ) : (
                  <>
                    <ul className="m-0 mt-2 list-none p-0" aria-label="Daily targets">
                      {TARGET_FIELDS.filter((f) => targets[f.key] !== undefined).map((f) => (
                        <Row key={f.key} label={f.label}>
                          {targets[f.key]!.toLocaleString("en-IN")} {f.unit}
                        </Row>
                      ))}
                    </ul>
                    <div className="mt-3 flex flex-wrap gap-3">
                      <Button variant="secondary" onClick={() => setMode("targets")}>
                        Edit targets
                      </Button>
                      <Button variant="secondary" onClick={() => setMode("basics")}>
                        Edit basics
                      </Button>
                      {profile.targets_custom && basics && (
                        <Button
                          variant="tertiary"
                          onClick={() => void saveTargets(suggestTargets(basics, today), false)}
                        >
                          Use suggested
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}
          {!isNew && (mode === "view" || mode === "meals") && profile.meal_slots && (
            <Card>
              <CardHeader>
                <CardTitle>Your meals</CardTitle>
              </CardHeader>
              <CardContent>
                {mode === "meals" ? (
                  <MealsEditor
                    initial={profile.meal_slots}
                    dayKcal={targets.kcal}
                    busy={busy}
                    onSave={(meals, day) => void changeMeals(meals, day)}
                    onCancel={() => setMode("view")}
                  />
                ) : (
                  <>
                    <ul className="m-0 list-none p-0" aria-label="Your meals">
                      {profile.meal_slots.map((s) => (
                        <Row key={s.name} label={s.name}>
                          {s.kcal.toLocaleString("en-IN")} kcal
                        </Row>
                      ))}
                    </ul>
                    <Button variant="secondary" className="mt-3" onClick={() => setMode("meals")}>
                      Edit meals
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </section>
  );
}
