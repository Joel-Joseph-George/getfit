import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ToggleGroup } from "radix-ui";
import { useAuth } from "../auth/auth.tsx";
import type { Session } from "../auth/session.ts";
import { Button } from "../components/ui/button.tsx";
import { Card } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { SegmentedItem } from "../components/ui/segmented.tsx";
import { Switch } from "../components/ui/switch.tsx";
import { getDb } from "../data/db.ts";
import {
  BlockedError,
  pushSupport,
  readReminders,
  saveReminders,
  type Support,
} from "../data/reminders.ts";
import { platformOf, useInstall } from "../lib/install.ts";
import { ErrorText } from "../lib/use-action.tsx";
import { KINDS, type Kind, type Reminder, type Reminders } from "../push/reminders.ts";
import { LINK } from "./workout-common.tsx";
import { SettingsTitle } from "./settings-title.tsx";

/** Reminders to log food, weight and workouts (#48), for this device. */

const NAMES: Record<Kind, string> = {
  food: "Food",
  weight: "Weight",
  workout: "Workouts",
};
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function ReminderCard({
  kind,
  value,
  onChange,
}: {
  kind: Kind;
  value: Reminder;
  onChange: (next: Reminder) => void;
}) {
  const name = NAMES[kind];
  return (
    <Card role="group" aria-label={name} className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 font-head text-row-lg font-bold uppercase">{name}</h2>
        <Switch
          aria-label={`${name} reminders`}
          checked={value.on}
          onCheckedChange={(on) => onChange({ ...value, on })}
        />
      </div>
      {value.on && (
        <>
          <div className="flex flex-wrap gap-3">
            {value.times.map((time, i) => (
              <div key={i} className="min-w-32 flex-1">
                <Label htmlFor={`${kind}-${i}`}>
                  {value.times.length > 1 ? `Time ${i + 1}` : "Time"}
                </Label>
                <Input
                  id={`${kind}-${i}`}
                  type="time"
                  required
                  value={time}
                  onChange={(e) =>
                    onChange({ ...value, times: value.times.with(i, e.target.value) })
                  }
                />
              </div>
            ))}
          </div>
          <ToggleGroup.Root
            type="multiple"
            aria-label="Days"
            className="grid grid-cols-7 gap-1"
            value={value.days.map(String)}
            onValueChange={(days) => onChange({ ...value, days: days.map(Number).sort() })}
          >
            {DAYS.map((day, i) => (
              <SegmentedItem key={day} value={String(i)} aria-label={day} className="min-w-0 px-0">
                {day[0]}
              </SegmentedItem>
            ))}
          </ToggleGroup.Root>
        </>
      )}
    </Card>
  );
}

/** What has to be fixed before saving, if anything. */
function problemWith(reminders: Reminders): string | undefined {
  for (const kind of KINDS) {
    const { on, times, days } = reminders[kind];
    if (on && times.includes("")) return `Choose a time for ${NAMES[kind].toLowerCase()}.`;
    if (on && !days.length) return `Choose at least one day for ${NAMES[kind].toLowerCase()}.`;
  }
  return undefined;
}

const BLOCKED =
  "Notifications are turned off for Gritleaf. Allow them in your phone's or browser's settings, then come back.";

function ReminderForm({ session, saved }: { session: Session; saved: Reminders }) {
  const [reminders, setReminders] = useState(saved);
  const [state, setState] = useState<"editing" | "saving" | "saved">("editing");
  const [error, setError] = useState<string>();

  const save = async () => {
    const problem = problemWith(reminders);
    setError(problem);
    if (problem) return;
    setState("saving");
    try {
      await saveReminders(getDb(), session, reminders);
      setState("saved");
    } catch (cause) {
      setState("editing");
      if (cause instanceof BlockedError) return setError(BLOCKED);
      console.error("Saving reminders failed", cause);
      setError("Your reminders weren't saved. Check your connection, then try again.");
    }
  };

  const anyOn = KINDS.some((kind) => reminders[kind].on);
  return (
    <>
      {KINDS.map((kind) => (
        <ReminderCard
          key={kind}
          kind={kind}
          value={reminders[kind]}
          onChange={(next) => {
            setReminders({ ...reminders, [kind]: next });
            setState("editing");
            setError(undefined);
          }}
        />
      ))}
      <ErrorText>{error}</ErrorText>
      <Button disabled={state === "saving"} onClick={() => void save()}>
        Save reminders
      </Button>
      <p className="m-0" role="status">
        {state === "saved" &&
          (anyOn ? "Saved. This device will remind you." : "Saved. Reminders are off here.")}
      </p>
    </>
  );
}

/** Why there's nothing to set here, and what to do about it. */
function NotHere({ support }: { support: Support }) {
  const installed = useInstall() === "app";
  if (support === "blocked") return <p className="m-0">{BLOCKED}</p>;
  if (!installed && platformOf() !== "other")
    return (
      <p className="m-0">
        Reminders work once Gritleaf is installed.{" "}
        <Link to="/data" hash="install" className={LINK}>
          Show me how
        </Link>
      </p>
    );
  return <p className="m-0">This browser can't show reminders.</p>;
}

export function RemindersPage() {
  const { user, session } = useAuth();
  const [loaded, setLoaded] = useState<{ support: Support; saved: Reminders }>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([pushSupport(), readReminders(getDb())]).then(
      ([support, saved]) => live && setLoaded({ support, saved }),
      (cause: unknown) => {
        console.error("Reading the reminders failed", cause);
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, []);

  return (
    <section className="page flex max-w-xl flex-col gap-4" aria-labelledby="page-title">
      <SettingsTitle className="mb-0">Reminders</SettingsTitle>
      <p className="m-0">
        A notification on this device when it's time to log. It can come up to five minutes late.
      </p>
      {failed && <ErrorText>Your reminders didn't load. Open this page again.</ErrorText>}
      {loaded &&
        (loaded.support !== "ready" ? (
          <NotHere support={loaded.support} />
        ) : user && session ? (
          <ReminderForm session={session} saved={loaded.saved} />
        ) : (
          <p className="m-0">
            Gritleaf's server sends the reminders, so they need an account.{" "}
            <Link to="/account" className={LINK}>
              Sign in
            </Link>
          </p>
        ))}
    </section>
  );
}
