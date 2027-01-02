import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import { showGoogleButton } from "../auth/google.ts";
import { AuthError, type Session, type User } from "../auth/session.ts";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import type { SyncStatus } from "../data/sync-runner.ts";
import { LINK } from "./workout-common.tsx";
import { useSync } from "../shell/sync.tsx";
import { useOnlineStatus } from "../shell/useOnlineStatus.ts";
import { SettingsTitle } from "./settings-title.tsx";

/** Account (#35): sign in with Google, see who is signed in, sign out. */

const PROBLEMS: Record<string, string> = {
  not_invited:
    "This Google account isn't invited. Ask the friend who runs Gritleaf for an invite link.",
  invite_over: "This invite link doesn't work any more. Ask your friend for a new one.",
  unconfirmed_email: "Use a Gmail or Google Workspace account.",
  too_many_requests: "Too many tries. Wait a minute, then try again.",
};

/** The server takes a sign-in for 10 minutes after the button was drawn; renewed before that. */
const RENEW_MS = 8 * 60_000;
const CHECK_MS = 30_000;

export function SignInCard({ session, invite }: { session: Session; invite?: string }) {
  const online = useOnlineStatus();
  const place = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string>();
  const [state, setState] = useState<"loading" | "ready" | "signing-in" | "failed">("loading");
  /** Each try needs a new nonce, so a new button. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!online) return;
    const ended = new AbortController();
    const live = () => !ended.signal.aborted;
    const signIn = (credential: string) => {
      setError(undefined);
      setState("signing-in");
      // On success this card goes away.
      session.signIn(credential, invite).catch((cause: unknown) => {
        if (!live()) return;
        const problem = cause instanceof AuthError ? PROBLEMS[cause.code] : undefined;
        if (!problem) console.error("Signing in failed", cause);
        setError(problem ?? "Signing in didn't work. Try again.");
        setState("loading");
        setAttempt((n) => n + 1);
      });
    };
    showGoogleButton(place.current!, session.start(), signIn, ended.signal).then(
      () => live() && setState("ready"),
      (cause: unknown) => {
        if (!live()) return;
        console.error("Showing Google's button failed", cause);
        setState("failed");
      },
    );
    return () => ended.abort();
  }, [session, invite, online, attempt]);

  useEffect(() => {
    if (state !== "ready") return;
    const drawn = Date.now();
    // Not while another window has the focus: that's Google's, with a sign-in under way.
    const renew = () => {
      if (Date.now() - drawn < RENEW_MS || !document.hasFocus()) return;
      setState("loading");
      setAttempt((n) => n + 1);
    };
    const timer = setInterval(renew, CHECK_MS);
    window.addEventListener("focus", renew);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", renew);
    };
  }, [state]);

  const retry = () => {
    setState("loading");
    setAttempt((n) => n + 1);
  };

  return (
    <Card role="group" aria-label="Sign in">
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0">
          Gritleaf is for invited friends. Sign in to have what you log on all your devices. What's
          already on this device joins your account.
        </p>
        <p className="m-0 text-secondary text-muted">
          Everything works without signing in too. Google tells Gritleaf your name and email
          address.{" "}
          <Link to="/privacy" className={LINK}>
            What Gritleaf keeps, and who can see it
          </Link>
        </p>
        {/* One place for the text and the button, so nothing moves when it's ready. */}
        <div className="grid min-h-11 grid-cols-1 items-center *:[grid-area:1/1]">
          <p className="m-0" role="status">
            {!online && "You're offline. Connect to the internet to sign in."}
            {online && state === "loading" && "Loading Google's button…"}
            {online && state === "signing-in" && "Signing in…"}
            {online && state === "failed" && "Google's button didn't load."}
          </p>
          {/* Google draws its button in here. Its frame is light, and in a dark page the
              browser would paint a white box behind it. */}
          <div
            ref={place}
            className={cn("h-11 scheme-light", (!online || state !== "ready") && "invisible")}
          />
        </div>
        {online && state === "failed" && (
          <div>
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </CardContent>
    </Card>
  );
}

const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

function syncText(status: SyncStatus | null): string {
  switch (status?.state) {
    case "idle":
      return status.syncedAt ? `Synced at ${clock.format(status.syncedAt)}.` : "Not synced yet.";
    case "syncing":
      return "Syncing…";
    case "offline":
      return "You're offline. Your changes sync when you're back online.";
    case "failed":
      return "Syncing didn't work. Your changes are safe here, and it tries again by itself.";
    case "other-account":
      return "Not syncing: this device has another account's data. Sign in with that account, or delete the data under Data on this device.";
    default:
      return "Not synced yet.";
  }
}

function SignedInCard({ user, session }: { user: User; session: Session }) {
  const { status } = useSync();
  const { run, error, busy } = useAction();
  return (
    <Card role="group" aria-label="Signed in">
      <CardHeader>
        <CardTitle>Signed in</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0 break-words">
          {user.name}
          <br />
          <span className="text-muted">{user.email}</span>
        </p>
        <p className="m-0" role="status" data-testid="sync-status">
          {syncText(status)}
        </p>
        <p className="m-0">Signing out leaves everything you've logged on this device.</p>
        <div>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const [{ endReminders }, { getDb }] = await Promise.all([
                  import("../data/reminders.ts"),
                  import("../data/db.ts"),
                ]);
                // First: it needs the account.
                await endReminders(getDb(), session);
                await session.signOut();
              }, "Signing out didn't work. Check your connection, then try again.")
            }
          >
            Sign out
          </Button>
        </div>
        <ErrorText>{error}</ErrorText>
      </CardContent>
    </Card>
  );
}

function DeleteAccountCard({ session }: { session: Session }) {
  const { run, error, setError, busy } = useAction();
  const [asking, setAsking] = useState(false);
  const remove = () =>
    void run(async () => {
      // Loaded first: once the account is gone, nothing should be able to fail.
      const [{ leaveAccount }, { alone }, { getDb }, { forgetReminders }] = await Promise.all([
        import("../data/backup.ts"),
        import("../data/sync-runner.ts"),
        import("../data/db.ts"),
        import("../data/reminders.ts"),
      ]);
      await session.deleteAccount();
      await alone(() => leaveAccount(getDb()));
      await forgetReminders(getDb());
    }, "Your account wasn't deleted. Check your connection, then try again.");
  return (
    <Card role="group" aria-label="Delete account">
      <CardHeader>
        <CardTitle>Delete account</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0">Removes your account and everything Gritleaf's server has of you.</p>
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              setError(undefined);
              setAsking(true);
            }}
          >
            Delete my account
          </Button>
        </div>
      </CardContent>
      <Sheet open={asking} onOpenChange={setAsking}>
        <SheetContent
          title="Delete your account?"
          description="This can't be undone."
          footer={
            <>
              <Button className="flex-1" onClick={() => setAsking(false)}>
                Keep my account
              </Button>
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={remove}>
                Delete account
              </Button>
            </>
          }
        >
          <p className="m-0">
            Your devices stop syncing and are signed out. What's already on them stays there: clear
            it on each one under Data on this device.
          </p>
          <ErrorText>{error}</ErrorText>
        </SheetContent>
      </Sheet>
    </Card>
  );
}

export function AccountPage() {
  const { user, session } = useAuth();
  return (
    <section className="page" aria-labelledby="page-title">
      <SettingsTitle>Account</SettingsTitle>
      {session &&
        (user ? (
          <div className="flex flex-col gap-4">
            <SignedInCard user={user} session={session} />
            <DeleteAccountCard session={session} />
          </div>
        ) : (
          <SignInCard session={session} />
        ))}
    </section>
  );
}
