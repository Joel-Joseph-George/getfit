import { Link, useLocation } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { useInstall } from "../lib/install.ts";
import { SignInCard } from "./account.tsx";
import { LINK } from "./workout-common.tsx";

/** Where an invite link opens (#43). The code is after the "#". */

function JoinedCard({ name }: { name: string }) {
  const inApp = useInstall() === "app";
  return (
    <Card role="group" aria-label="You're in">
      <CardHeader>
        <CardTitle>You're in</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0">Signed in as {name}. You don't need the link again.</p>
        {!inApp && (
          <p className="m-0">
            Next, add Gritleaf to your Home Screen and sign in there with the same Google account.{" "}
            <Link to="/data" hash="install" className={LINK}>
              Show me how
            </Link>
          </p>
        )}
        <Button asChild>
          <Link to="/food">Start logging</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function JoinPage() {
  const { user, session } = useAuth();
  const code = useLocation({ select: (l) => l.hash });
  return (
    <section className="page flex max-w-xl flex-col gap-4" aria-labelledby="page-title">
      <h1 id="page-title" className="page-title mb-0">
        Join Gritleaf
      </h1>
      <p className="m-0">
        A friend invited you. Gritleaf is a food and workout diary that knows Kerala dishes.
      </p>
      {user ? (
        <JoinedCard name={user.name} />
      ) : (
        session && <SignInCard session={session} {...(code ? { invite: code } : {})} />
      )}
    </section>
  );
}
