import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import type { Session } from "../auth/session.ts";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Label, Textarea } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import {
  MAX_TEXT,
  newDraft,
  readDraft,
  readFeedback,
  removeFeedback,
  saveDraft,
  sendFeedback,
  type Note,
} from "../data/feedback.ts";
import { lastPage } from "../lib/last-page.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useOnlineStatus } from "../shell/useOnlineStatus.ts";
import { SettingsTitle } from "./settings-title.tsx";
import { LINK } from "./workout-common.tsx";

/** Notes about the app (#164): writing one, and a list for the people who run Gritleaf. */

const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const TRY_AGAIN = "Check your connection, then try again.";

function Write({ session, onSent }: { session: Session; onSent: () => void }) {
  const online = useOnlineStatus();
  const { run, error, busy } = useAction();
  const [draft, setDraft] = useState(
    () => readDraft(globalThis.localStorage) ?? newDraft(lastPage()),
  );
  const [sent, setSent] = useState(false);

  const change = (next: typeof draft) => {
    setDraft(next);
    saveDraft(globalThis.localStorage, next);
  };
  const send = () =>
    void run(async () => {
      await sendFeedback(session, draft);
      change(newDraft(draft.page));
      setSent(true);
      onSent();
    }, "Your note wasn't sent. It's kept here, so you can try again later.");

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div>
        <Label htmlFor="feedback-text">What's wrong, or what would you like?</Label>
        <Textarea
          id="feedback-text"
          rows={6}
          maxLength={MAX_TEXT}
          value={draft.text}
          readOnly={busy}
          onChange={(e) => {
            setSent(false);
            change({ ...draft, text: e.target.value });
          }}
        />
      </div>
      <p className="m-0 text-secondary text-muted">
        It goes to the friend who runs Gritleaf, with your name and the app's version (
        {__APP_VERSION__})
        {draft.page && (
          <>
            {" "}
            and the page you were on (<span className="break-words">{draft.page}</span>)
          </>
        )}
        . Nothing you logged goes with it.
      </p>
      <div>
        <Button type="submit" disabled={busy || !online || !draft.text.trim()}>
          Send
        </Button>
      </div>
      {/* Always there, so screen readers hear the change. */}
      <p className="m-0 font-semibold empty:hidden" role="status">
        {!online
          ? "You're offline. What you write is kept here until you can send it."
          : sent
            ? "Sent. Thank you!"
            : ""}
      </p>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

function NoteItem({ note, onRemove }: { note: Note; onRemove: () => void }) {
  return (
    <li className="flex flex-col gap-1 border-t border-line pt-3 first:border-0 first:pt-0">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 break-words">
          <strong>{note.name}</strong>
          <span className="block text-secondary text-muted">
            {day.format(note.sentAt)}, version {note.version}
          </span>
          {note.page && (
            <span className="block text-secondary break-words text-muted">{note.page}</span>
          )}
        </span>
        <Button
          variant="secondary"
          size="sm"
          aria-label={`Remove the note from ${note.name}`}
          onClick={onRemove}
        >
          Remove
        </Button>
      </div>
      <p className="m-0 break-words whitespace-pre-line">{note.text}</p>
    </li>
  );
}

/** `sent` changes when this person sent one themself: then the list is read again. */
function Notes({ session, sent }: { session: Session; sent: number }) {
  const { run, error, busy } = useAction();
  const removing = useAction();
  const [notes, setNotes] = useState<Note[]>();
  const [asking, setAsking] = useState<Note>();
  const load = useCallback(
    () =>
      run(async () => setNotes(await readFeedback(session)), `The notes didn't load. ${TRY_AGAIN}`),
    [run, session],
  );
  useEffect(() => void load(), [load, sent]);
  const remove = (note: Note) =>
    void removing.run(async () => {
      await removeFeedback(session, note.id);
      setAsking(undefined);
      setNotes((all) => all?.filter((n) => n.id !== note.id));
    }, `The note wasn't removed. ${TRY_AGAIN}`);

  return (
    <Card role="group" aria-label="What people sent">
      <CardHeader>
        <CardTitle>What people sent</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!notes && !error && <p className="m-0">Loading…</p>}
        {notes?.length === 0 && <p className="m-0">Nothing yet.</p>}
        {!!notes?.length && (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {notes.map((note) => (
              <NoteItem
                key={note.id}
                note={note}
                onRemove={() => {
                  removing.setError(undefined);
                  setAsking(note);
                }}
              />
            ))}
          </ul>
        )}
        <ErrorText>{error}</ErrorText>
        {error && (
          <div>
            <Button variant="secondary" disabled={busy} onClick={() => void load()}>
              Try again
            </Button>
          </div>
        )}
      </CardContent>
      <Sheet open={asking !== undefined} onOpenChange={(open) => !open && setAsking(undefined)}>
        {asking && (
          <SheetContent
            title="Remove this note?"
            description="This can't be undone."
            footer={
              <>
                <Button className="flex-1" onClick={() => setAsking(undefined)}>
                  Cancel
                </Button>
                <Button
                  variant="secondary"
                  className="flex-1"
                  disabled={removing.busy}
                  onClick={() => remove(asking)}
                >
                  Remove
                </Button>
              </>
            }
          >
            <p className="m-0 break-words whitespace-pre-line">{asking.text}</p>
            <ErrorText>{removing.error}</ErrorText>
          </SheetContent>
        )}
      </Sheet>
    </Card>
  );
}

export function FeedbackPage() {
  const { user, session } = useAuth();
  const [sent, setSent] = useState(0);
  return (
    <section className="page flex max-w-xl flex-col gap-4" aria-labelledby="page-title">
      <SettingsTitle className="mb-0">Send feedback</SettingsTitle>
      {user && session ? (
        <>
          <Write key={user.id} session={session} onSent={() => setSent((n) => n + 1)} />
          {user.canInvite && <Notes session={session} sent={sent} />}
        </>
      ) : (
        <p className="m-0">
          Sign in first, so the friend who runs Gritleaf knows who to ask.{" "}
          <Link to="/account" className={LINK}>
            Sign in
          </Link>
        </p>
      )}
    </section>
  );
}
