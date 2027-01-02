import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import { Button } from "../components/ui/button.tsx";
import type { GritleafDB } from "../data/db.ts";
import { platformOf, useInstall, type Platform } from "../lib/install.ts";
import { LINK } from "./workout-common.tsx";

/**
 * On iPhones, for people who aren't signed in (#102). Safari deletes what a website
 * saved after 7 days without a tap on it, but never does that to an app on the Home
 * Screen (webkit.org/tracking-prevention). That app has its own storage, so it starts
 * empty: its first page says where earlier entries are.
 */

export const HINT_KEY = "gritleaf.installHint";

const signIn = (text: string) => (
  <Link to="/account" className={LINK}>
    {text}
  </Link>
);

function wasClosed(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === "closed";
  } catch {
    return false; // Storage can be blocked: show the hint.
  }
}

export function InstallHint({
  db,
  platform = platformOf(),
}: {
  db: GritleafDB;
  platform?: Platform;
}) {
  const { user } = useAuth();
  const inApp = useInstall() === "app";
  const [closed, setClosed] = useState(wasClosed);
  const [empty, setEmpty] = useState(false);
  const wanted = platform === "ios" && !user && !closed;

  useEffect(() => {
    if (!wanted || !inApp) return;
    let live = true;
    // Every change is in the outbox until it's synced, so without an account it's all there.
    db.outbox.count().then(
      (n) => live && setEmpty(n === 0),
      (cause: unknown) => console.error("Counting what's logged failed", cause),
    );
    return () => {
      live = false;
    };
  }, [db, wanted, inApp]);

  if (!wanted || (inApp && !empty)) return null;

  function close() {
    setClosed(true);
    try {
      localStorage.setItem(HINT_KEY, "closed");
    } catch {
      // Not saved: it comes back next time.
    }
  }

  return (
    <aside aria-label="Keep your data" className="border-l-4 border-text pl-3">
      <p className="m-0">
        {inApp ? (
          <>
            <strong>Logged something in Safari?</strong> It's still there. {signIn("Sign in")} here
            and in Safari and it comes over, or restore a backup from Safari.
          </>
        ) : (
          <>
            <strong>Add Gritleaf to your Home Screen.</strong> Safari deletes what you've logged
            after 7 days without a visit. The app keeps it. Or {signIn("sign in")}, and your account
            keeps a copy.
          </>
        )}
      </p>
      <div className="mt-2 flex gap-2">
        <Button asChild variant="secondary" size="sm">
          {inApp ? (
            <Link to="/data">Restore a backup</Link>
          ) : (
            <Link to="/data" hash="install">
              Show me how
            </Link>
          )}
        </Button>
        <Button variant="tertiary" size="sm" onClick={close}>
          Not now
        </Button>
      </div>
    </aside>
  );
}
