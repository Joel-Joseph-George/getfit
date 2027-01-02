import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import type { Session } from "../auth/session.ts";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import {
  makeInvite,
  readInvites,
  removeFriend,
  stopInvite,
  type Friend,
  type Invite,
} from "../data/invites.ts";
import { shareLink } from "../lib/share-link.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { SettingsTitle } from "./settings-title.tsx";
import { LINK } from "./workout-common.tsx";

/** Inviting friends (#43): only for the people who run Gritleaf. */

const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const TRY_AGAIN = "Check your connection, then try again.";

const people = (n: number) => (n === 1 ? "1 more person" : `${n} more people`);

function LinkCard({
  session,
  invite,
  onChange,
}: {
  session: Session;
  invite: Invite | undefined;
  onChange: (invite: Invite | undefined) => void;
}) {
  const { run, error, busy } = useAction();
  /** Only known right after making it. */
  const [link, setLink] = useState<string>();
  const [copied, setCopied] = useState(false);
  const shown = invite && link;

  const make = () =>
    void run(async () => {
      const made = await makeInvite(session);
      setLink(made.link);
      setCopied(false);
      onChange(made.invite);
    }, `The link wasn't made. ${TRY_AGAIN}`);
  const stop = () =>
    void run(async () => {
      await stopInvite(session);
      onChange(undefined);
    }, `The link still works. ${TRY_AGAIN}`);
  const share = () =>
    void run(async () => {
      setCopied(await shareLink("Join me on Gritleaf", link!));
    }, "Sharing didn't work. Select the link and copy it yourself.");

  return (
    <Card role="group" aria-label="Invite link">
      <CardHeader>
        <CardTitle>Invite link</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0">
          Send it to your friends. They open it and sign in with their own Google account.
        </p>
        {shown && (
          <>
            <div>
              <Label htmlFor="invite-link">Your link</Label>
              <Input id="invite-link" readOnly value={link} onFocus={(e) => e.target.select()} />
            </div>
            <Button onClick={share}>{copied ? "Copied" : "Share link"}</Button>
          </>
        )}
        <p className="m-0 text-secondary text-muted" role="status">
          {invite
            ? `Works until ${day.format(invite.expiresAt)}, for ${people(invite.placesLeft)}.`
            : "No link works now."}
          {invite && !link && " Gritleaf can't show it again, but you can make a new one."}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button variant={shown ? "secondary" : "primary"} disabled={busy} onClick={make}>
            {invite ? "Make a new link" : "Make a link"}
          </Button>
          {invite && (
            <Button variant="secondary" disabled={busy} onClick={stop}>
              Stop this link
            </Button>
          )}
        </div>
        {invite && <p className="m-0 text-secondary text-muted">A new link stops the old one.</p>}
        <ErrorText>{error}</ErrorText>
      </CardContent>
    </Card>
  );
}

function FriendsCard({
  session,
  friends,
  onRemoved,
}: {
  session: Session;
  friends: Friend[];
  onRemoved: (friend: Friend) => void;
}) {
  const { run, error, setError, busy } = useAction();
  const [asking, setAsking] = useState<Friend>();
  const remove = (friend: Friend) =>
    void run(async () => {
      await removeFriend(session, friend.id);
      setAsking(undefined);
      onRemoved(friend);
    }, `${friend.name} wasn't removed. ${TRY_AGAIN}`);
  return (
    <Card role="group" aria-label="Who joined">
      <CardHeader>
        <CardTitle>Who joined</CardTitle>
      </CardHeader>
      <CardContent>
        {friends.length === 0 && <p className="m-0">Nobody yet.</p>}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {friends.map((friend) => (
            <li key={friend.id} className="flex items-center justify-between gap-3">
              <span className="min-w-0 break-words">
                {friend.name}
                <span className="block text-secondary text-muted">{friend.email}</span>
                <span className="block text-secondary text-muted">
                  Joined {day.format(friend.joinedAt)}
                </span>
              </span>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Remove ${friend.name}`}
                onClick={() => {
                  setError(undefined);
                  setAsking(friend);
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
      <Sheet open={asking !== undefined} onOpenChange={(open) => !open && setAsking(undefined)}>
        {asking && (
          <SheetContent
            title={`Remove ${asking.name}?`}
            description="They're signed out within 15 minutes and can't sign in again. Your invite link stops too."
            footer={
              <>
                <Button className="flex-1" onClick={() => setAsking(undefined)}>
                  Cancel
                </Button>
                <Button
                  variant="secondary"
                  className="flex-1"
                  disabled={busy}
                  onClick={() => remove(asking)}
                >
                  Remove
                </Button>
              </>
            }
          >
            <p className="m-0">
              What they logged stays on their own devices and on the server, so nothing is lost if
              you invite them again.
            </p>
            <ErrorText>{error}</ErrorText>
          </SheetContent>
        )}
      </Sheet>
    </Card>
  );
}

function Invites({ session }: { session: Session }) {
  const { run, error, busy } = useAction();
  const [data, setData] = useState<{ invite: Invite | undefined; friends: Friend[] }>();
  const load = useCallback(
    () =>
      run(
        async () => setData(await readInvites(session)),
        `Your invites didn't load. ${TRY_AGAIN}`,
      ),
    [run, session],
  );
  useEffect(() => void load(), [load]);

  if (!data)
    return error ? (
      <>
        <ErrorText>{error}</ErrorText>
        <div>
          <Button variant="secondary" disabled={busy} onClick={() => void load()}>
            Try again
          </Button>
        </div>
      </>
    ) : (
      <p className="m-0">Loading…</p>
    );
  return (
    <>
      <LinkCard
        session={session}
        invite={data.invite}
        onChange={(invite) => setData({ ...data, invite })}
      />
      <FriendsCard
        session={session}
        friends={data.friends}
        onRemoved={({ id }) =>
          setData({ invite: undefined, friends: data.friends.filter((f) => f.id !== id) })
        }
      />
    </>
  );
}

export function InvitePage() {
  const { user, session } = useAuth();
  return (
    <section className="page flex max-w-xl flex-col gap-4" aria-labelledby="page-title">
      <SettingsTitle className="mb-0">Invite friends</SettingsTitle>
      {user?.canInvite && session ? (
        <Invites key={user.id} session={session} />
      ) : (
        <p className="m-0">
          Only the friend who runs Gritleaf can invite people.{" "}
          {!user && (
            <Link to="/account" className={LINK}>
              Sign in
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
