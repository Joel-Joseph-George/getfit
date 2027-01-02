import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import type { Session } from "../auth/session.ts";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import {
  makeHealthKey,
  readHealthLink,
  removeHealthKey,
  type HealthLink,
} from "../data/health-key.ts";
import { platformOf, useInstall } from "../lib/install.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { LINK } from "./workout-common.tsx";
import { SettingsTitle } from "./settings-title.tsx";

/** Connecting Apple Health (#44): the key for the iPhone's shortcut, and whether it works. */

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

/**
 * Made by scripts/make-health-shortcut.ts. A plain download: iOS 27 refuses
 * `shortcuts://import-shortcut` links to a site of our own.
 */
const SHORTCUT_FILE = "/Gritleaf%20Health.shortcut";
/** An installed app shows a blank page for a download, so there Safari opens it (iOS 17+). */
const inSafari = (path: string) => `x-safari-${location.origin}${path}`;

const TRY_AGAIN = "Check your connection, then try again.";

function NewKey({ value }: { value: string }) {
  const { run, error } = useAction();
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void run(async () => {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    }, "Copying didn't work. Select the key and copy it yourself.");
  return (
    <div className="flex flex-col gap-3">
      <div>
        <Label htmlFor="health-key">Your key</Label>
        <Input id="health-key" readOnly value={value} onFocus={(e) => e.target.select()} />
      </div>
      <p className="m-0">
        Copy it now: Gritleaf can't show it again. Don't share it. Anyone who has it can add health
        numbers to your account, but can't see anything.
      </p>
      <Button onClick={copy}>{copied ? "Copied" : "Copy key"}</Button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function ConnectCard({ session, link }: { session: Session; link: HealthLink }) {
  const { run, error, setError, busy } = useAction();
  const [{ connected, receivedAt }, setLink] = useState(link);
  const [key, setKey] = useState<string>();
  const [asking, setAsking] = useState<"replace" | "stop">();

  const make = () =>
    void run(async () => {
      setKey(await makeHealthKey(session));
      setLink({ connected: true, receivedAt: undefined });
      setAsking(undefined);
    }, `The key wasn't made. ${TRY_AGAIN}`);
  const stop = () =>
    void run(async () => {
      await removeHealthKey(session);
      setKey(undefined);
      setLink({ connected: false, receivedAt: undefined });
      setAsking(undefined);
    }, `Apple Health is still connected. ${TRY_AGAIN}`);
  const ask = (what: "replace" | "stop") => {
    setError(undefined);
    setAsking(what);
  };

  return (
    <Card role="group" aria-label="Connection">
      <CardHeader>
        <CardTitle>Connection</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0" role="status">
          {!connected
            ? "Not connected."
            : receivedAt
              ? `Last numbers came ${when.format(receivedAt)}.`
              : "Key made. No numbers have come with it yet."}
        </p>
        {key && <NewKey value={key} />}
        {connected ? (
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => ask("replace")}>
              Make a new key
            </Button>
            <Button variant="secondary" onClick={() => ask("stop")}>
              Disconnect
            </Button>
          </div>
        ) : (
          <Button disabled={busy} onClick={make}>
            Make a key
          </Button>
        )}
        {!asking && <ErrorText>{error}</ErrorText>}
      </CardContent>
      <Sheet open={asking !== undefined} onOpenChange={(open) => !open && setAsking(undefined)}>
        <SheetContent
          title={asking === "stop" ? "Disconnect Apple Health?" : "Make a new key?"}
          description={
            asking === "stop"
              ? "Numbers stop coming. The ones you have stay."
              : "The old key stops working. Put the new one in the first box of your shortcut."
          }
          footer={
            <>
              <Button className="flex-1" onClick={() => setAsking(undefined)}>
                Cancel
              </Button>
              <Button
                variant="secondary"
                className="flex-1"
                disabled={busy}
                onClick={asking === "stop" ? stop : make}
              >
                {asking === "stop" ? "Disconnect" : "Make a new key"}
              </Button>
            </>
          }
        >
          <ErrorText>{error}</ErrorText>
        </SheetContent>
      </Sheet>
    </Card>
  );
}

/** What to do on the iPhone, with the words that iOS 27 shows. */
function StepsCard() {
  const installed = useInstall() === "app";
  return (
    <Card role="group" aria-label="On your iPhone">
      <CardHeader>
        <CardTitle>On your iPhone</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {platformOf() !== "ios" && (
          <p className="m-0">This needs an iPhone. Open this page there to add the shortcut.</p>
        )}
        <ol className="m-0 flex list-decimal flex-col gap-2 pl-5">
          <li>Make a key above and copy it.</li>
          <li>
            Download the shortcut with the button below. In Safari, tap the page menu on the left of
            the address bar, then <b>Downloads</b>, then <b>Gritleaf Health</b>.
          </li>
          <li>
            Tap <b>Set Up Shortcut</b> and paste the key. Tap ✕ to close the keyboard, then{" "}
            <b>Next</b>.
          </li>
          <li>
            No Apple Watch? Change yes to no. Then only your steps are sent. Tap <b>Add Shortcut</b>
            .
          </li>
          <li>
            Tap ▶ to run it once. Turn on each kind of Health data it asks for; the past 30 days are
            enough. When it asks to send them, tap <b>Always Allow</b>.
          </li>
          <li>
            At the top of the shortcut, tap the arrow next to 1:00 PM and turn on <b>Enabled</b>. Do
            the same for 9:00 PM. From then on it sends by itself.
          </li>
        </ol>
        {platformOf() === "ios" && (
          <Button asChild variant="secondary">
            <a href={installed ? inSafari(SHORTCUT_FILE) : SHORTCUT_FILE}>Download the shortcut</a>
          </Button>
        )}
        <p className="m-0 text-secondary text-muted">
          If your iPhone is locked at that time, the numbers may come with the next run. Before iOS
          27 there are no times at the top: in Shortcuts, add an automation for a time of day that
          runs Gritleaf Health.
        </p>
      </CardContent>
    </Card>
  );
}

function Connection({ session }: { session: Session }) {
  const [link, setLink] = useState<HealthLink | "failed">();
  const load = useCallback(
    () =>
      readHealthLink(session).catch((cause: unknown) => {
        console.error("Reading the Apple Health connection failed", cause);
        return "failed" as const;
      }),
    [session],
  );
  useEffect(() => {
    let live = true;
    void load().then((next) => live && setLink(next));
    return () => {
      live = false;
    };
  }, [load]);

  if (!link) return <p className="m-0">Loading…</p>;
  if (link !== "failed")
    return (
      <>
        <ConnectCard session={session} link={link} />
        <StepsCard />
      </>
    );
  const retry = () => {
    setLink(undefined);
    void load().then(setLink);
  };
  return (
    <>
      <ErrorText>{`The connection didn't load. ${TRY_AGAIN}`}</ErrorText>
      <div>
        <Button variant="secondary" onClick={retry}>
          Try again
        </Button>
      </div>
    </>
  );
}

export function AppleHealthPage() {
  const { user, session } = useAuth();
  return (
    <section className="page flex max-w-xl flex-col gap-4" aria-labelledby="page-title">
      <SettingsTitle className="mb-0">Apple Health</SettingsTitle>
      <p className="m-0">
        Your iPhone can send your steps, active energy, exercise minutes and resting heart rate to
        Gritleaf. They show up under Progress on all your devices.
      </p>
      {user && session ? (
        <Connection key={user.id} session={session} />
      ) : (
        <p className="m-0">
          The numbers go through Gritleaf's server, so they need an account.{" "}
          <Link to="/account" className={LINK}>
            Sign in
          </Link>
        </p>
      )}
    </section>
  );
}
