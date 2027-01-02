import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import { Button } from "../components/ui/button.tsx";
import { Chevron } from "../components/ui/chevron.tsx";
import { createBody, toShown, unitOf, type BodyData } from "../data/body.ts";
import { getDb, type GritleafDB, type Profile } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import type { Goal } from "../lib/targets.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { ThemeSwitcher } from "../theme/ThemeSwitcher.tsx";

/** You (#102): what you aim for each day, your account, and the settings. */

const SETTINGS = [
  { to: "/reminders", label: "Reminders" },
  { to: "/apple-health", label: "Apple Health" },
  { to: "/data", label: "Data on this device" },
  { to: "/feedback", label: "Send feedback" },
  { to: "/privacy", label: "Privacy" },
] as const;

const GOALS: Record<Goal, string> = {
  lose: "Lose weight",
  maintain: "Keep your weight",
  gain: "Gain weight",
};
const MACROS = [
  { key: "protein_g", label: "Protein" },
  { key: "carbs_g", label: "Carbs" },
  { key: "fat_g", label: "Fat" },
  { key: "fibre_g", label: "Fibre" },
] as const;

const CARD = "border border-line bg-surface";
const ROW = "flex min-h-14 items-center justify-between gap-3 px-3.5";
const H2 = "m-0 mb-2 font-head text-row-lg font-bold uppercase";

/** "Lose weight · 74.6 kg now, goal 70 kg": the parts that are known. */
function aim(profile: Profile, { units, weight }: BodyData): string {
  const shown = (kg: number) => `${toShown(kg, "weight", units)} ${unitOf("weight", units)}`;
  const now = weight.at(-1);
  const weights = [
    now && `${shown(now.value)} now`,
    profile.target_weight_kg !== undefined && `goal ${shown(profile.target_weight_kg)}`,
  ].filter(Boolean);
  const goal = profile.goal && GOALS[profile.goal as Goal];
  return [goal, weights.join(", ")].filter(Boolean).join(" · ");
}

function Targets({ profile, body }: { profile: Profile | undefined; body: BodyData }) {
  const targets = profile?.macro_targets;
  if (!profile || !targets)
    return (
      <div className={`${CARD} p-3.5`}>
        <p className="m-0 mb-3">
          A few basics give you a daily calorie and macro target, split over your meals.
        </p>
        <Button asChild>
          <Link to="/profile">Set up your targets</Link>
        </Button>
      </div>
    );
  const line = aim(profile, body);
  return (
    <div className={CARD}>
      <div className="p-3.5">
        <p className="m-0">
          <strong className="tabular font-head text-hero">
            {targets.kcal.toLocaleString("en-GB")}
          </strong>{" "}
          <span className="text-muted">kcal a day</span>
        </p>
        <dl className="m-0 mt-3 grid grid-cols-4 gap-2">
          {MACROS.filter((m) => targets[m.key] !== undefined).map((m) => (
            <div key={m.key}>
              <dt className="text-secondary text-muted">{m.label}</dt>
              <dd className="tabular m-0 font-head text-row-lg font-bold">{targets[m.key]} g</dd>
            </div>
          ))}
        </dl>
        {line && <p className="m-0 mt-3 text-secondary text-muted">{line}</p>}
      </div>
      <Link to="/profile" className={`${ROW} border-t border-line`}>
        Profile and targets
        <Chevron className="size-5 text-muted" />
      </Link>
    </div>
  );
}

export function YouPage({ db = getDb() }: { db?: GritleafDB }) {
  const { user } = useAuth();
  const { run, error } = useAction();
  const [data, setData] = useState<{ profile: Profile | undefined; body: BodyData }>();
  const load = useCallback(async () => {
    const [[profile], body] = await Promise.all([
      createRepo(db, "profile").list(),
      createBody(db).load(),
    ]);
    setData({ profile, body });
  }, [db]);
  useEffect(() => {
    void run(load, "Couldn't load your targets. Reload to try again.");
  }, [load, run]);

  return (
    <section className="page flex max-w-xl flex-col gap-5" aria-labelledby="page-title">
      <h1 id="page-title" className="page-title mb-0">
        You
      </h1>
      {/* Nothing until the targets are there: they would push the settings down. */}
      {(data || error) && (
        <>
          <section aria-labelledby="targets-title">
            <h2 id="targets-title" className={H2}>
              Daily targets
            </h2>
            <ErrorText>{error}</ErrorText>
            {data && <Targets {...data} />}
          </section>
          <section aria-labelledby="settings-title">
            <h2 id="settings-title" className={H2}>
              Settings
            </h2>
            <div className={CARD}>
              <Link to="/account" className={ROW}>
                <span className="min-w-0">
                  {user ? "Account" : "Sign in"}
                  <span
                    className="block break-words text-secondary text-muted"
                    data-testid="signed-in-as"
                  >
                    {user ? `Signed in as ${user.name}` : "Not signed in"}
                  </span>
                </span>
                <Chevron className="size-5 text-muted" />
              </Link>
              {user?.canInvite && (
                <Link to="/invite" className={`${ROW} border-t border-line`}>
                  Invite friends
                  <Chevron className="size-5 text-muted" />
                </Link>
              )}
              <div className="border-t border-line px-3.5 py-3">
                <ThemeSwitcher />
              </div>
              <ul className="m-0 list-none p-0">
                {SETTINGS.map((s) => (
                  <li key={s.to} className="border-t border-line">
                    <Link to={s.to} className={ROW}>
                      {s.label}
                      <Chevron className="size-5 text-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
