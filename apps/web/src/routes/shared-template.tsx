import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { getDb } from "../data/db.ts";
import {
  addShared,
  codeIn,
  readTemplate,
  SHARED_PATH,
  type SharedTemplate,
} from "../data/share-template.ts";
import { useCatalog } from "../data/use-catalog.ts";
import { platformOf, useInstall } from "../lib/install.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useSettled } from "../lib/use-settled.ts";
import { TemplateCard } from "./template-card.tsx";
import { BACK_LINK, Page, type WorkoutPageProps } from "./workout-common.tsx";
import { useExerciseNames } from "./workout-hooks.ts";

/** A template from a friend (#50): opened from a link, or pasted here. */

export function SharedTemplatePage(props: Omit<WorkoutPageProps, "now">) {
  const hash = useLocation({ select: (l) => l.hash });
  const code = codeIn(`#${hash}`);
  const template = code ? readTemplate(code) : undefined;
  return (
    <Page title="Shared template">
      <p className="m-0 mb-4">
        <Link to="/gym" className={BACK_LINK}>
          Gym
        </Link>
      </p>
      <div className="flex max-w-2xl flex-col gap-3">
        {template ? (
          <>
            <SharedCard key={code} {...props} template={template} />
            <HomeScreenHint />
          </>
        ) : (
          <PasteForm damaged={hash !== ""} />
        )}
      </div>
    </Page>
  );
}

function SharedCard({
  template,
  db = getDb(),
  baseUrl,
  fetch,
}: Omit<WorkoutPageProps, "now"> & { template: SharedTemplate }) {
  const navigate = useNavigate();
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const { name, ready } = useExerciseNames(db, catalog);
  const settled = useSettled(ready);
  if (!settled) return null;
  return (
    <TemplateCard
      title={template.name}
      exercises={template.exercises.map(({ exercise, sets, reps }) => ({
        ...(typeof exercise === "string"
          ? { key: exercise, name: name(exercise) }
          : { key: `own ${exercise.name}`, name: exercise.name }),
        sets,
        reps,
      }))}
      onAdd={async () => {
        await addShared(db, template);
        await navigate({ to: "/gym" });
      }}
    />
  );
}

/** A link always opens in Safari, but the app on the Home Screen keeps its own data. */
function HomeScreenHint() {
  const installed = useInstall() === "app";
  const { run, error } = useAction();
  const [copied, setCopied] = useState(false);
  if (installed || platformOf() !== "ios") return null;
  const copy = () =>
    void run(async () => {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    }, "Copying didn't work. Copy the address from Safari instead.");
  return (
    <Card role="group" aria-label="Using the Home Screen app?">
      <CardHeader>
        <CardTitle>Using the Home Screen app?</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0">
          Add it there instead. Copy the link, open Gritleaf from your Home Screen, and go to Gym,{" "}
          <b>New template</b>, <b>Add one from a friend</b>.
        </p>
        <ErrorText>{error}</ErrorText>
        <Button variant="secondary" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </Button>
      </CardContent>
    </Card>
  );
}

const NOT_A_LINK = "That isn't a whole template link. Ask your friend to share it again.";

function PasteForm({ damaged }: { damaged: boolean }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [error, setError] = useState(damaged ? NOT_A_LINK : undefined);
  function submit(e: FormEvent) {
    e.preventDefault();
    const code = codeIn(text);
    if (!code || !readTemplate(code)) return setError(NOT_A_LINK);
    void navigate({ to: SHARED_PATH, hash: `t=${code}` });
  }
  return (
    <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
      <p className="m-0">
        A friend can share a template from Gym: open the template, then <b>Share</b>. Paste the link
        they sent you here.
      </p>
      <div>
        <Label htmlFor="shared-link">Link from a friend</Label>
        <Input
          id="shared-link"
          value={text}
          autoComplete="off"
          onChange={(e) => {
            setText(e.target.value);
            setError(undefined);
          }}
        />
      </div>
      <ErrorText>{error}</ErrorText>
      <div>
        <Button type="submit">Open</Button>
      </div>
    </form>
  );
}
