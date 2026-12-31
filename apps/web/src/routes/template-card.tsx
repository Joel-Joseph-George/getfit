import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { ErrorText, useAction } from "../lib/use-action.tsx";

/** A template to look at and add: from a friend (#50) or a ready-made one (#102). */
export function TemplateCard({
  title,
  about,
  exercises,
  added = false,
  oneOfMany = false,
  onAdd,
}: {
  title: string;
  about?: string;
  exercises: readonly { key: string; name: string; sets: number; reps: number }[];
  /** It's among theirs already. */
  added?: boolean;
  /** Beside others like it: no yellow button, as a page has one at most. */
  oneOfMany?: boolean;
  onAdd: () => Promise<unknown>;
}) {
  const { run, error, busy } = useAction();
  return (
    <Card role="group" aria-label={title}>
      <CardHeader>
        <CardTitle className="break-words">{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {about && <p className="m-0 text-muted">{about}</p>}
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Exercises">
          {exercises.map(({ key, name, sets, reps }) => (
            <li
              key={key}
              className="flex items-baseline justify-between gap-3 border-b border-line py-2"
            >
              <span className="min-w-0 break-words">{name}</span>
              <span className="tabular shrink-0 text-muted">
                {sets} × {reps}
              </span>
            </li>
          ))}
        </ul>
        <ErrorText>{error}</ErrorText>
        <Button
          variant={oneOfMany ? "secondary" : "primary"}
          disabled={busy || added}
          onClick={() => void run(onAdd, "The template wasn't added. Try again.")}
        >
          {added ? "In your templates" : "Add to my templates"}
        </Button>
      </CardContent>
    </Card>
  );
}
