import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import { ThemeSwitcher } from "../theme/ThemeSwitcher.tsx";

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="page" aria-labelledby="page-title">
      <h1 id="page-title" className="page-title">
        {title}
      </h1>
      <div className="placeholder">{children}</div>
    </section>
  );
}

export function FoodPage() {
  return (
    <Page title="Food">
      <p>Your meals for the day, slot by slot, will live here.</p>
      <p className="mt-4.5">
        <Link to="/profile" className="underline underline-offset-4">
          Your targets
        </Link>
      </p>
    </Page>
  );
}

export function GymPage() {
  return (
    <Page title="Gym">
      <p>Workouts, sets and Gym mode will live here.</p>
      <p className="mt-4.5">
        <Link to="/gym/exercises" className="underline underline-offset-4">
          Exercise library
        </Link>
      </p>
    </Page>
  );
}

export function ProgressPage() {
  return (
    <Page title="Progress">
      <p>Weight, measurements and training stats will live here.</p>
    </Page>
  );
}

export function FriendsPage() {
  const { user } = useAuth();
  return (
    <Page title="Friends">
      <p>Your friend group will live here.</p>
      <p className="muted" data-testid="signed-in-as">
        {user ? `Signed in as ${user.name}` : "Not signed in"}
      </p>
      {/* Settings get their own screen later; the theme choice lives here until then. */}
      <div className="mt-4.5">
        <ThemeSwitcher />
      </div>
      <p className="mt-4.5">
        <Link to="/profile" className="underline underline-offset-4">
          Profile and targets
        </Link>
      </p>
      <p className="mt-4.5">
        <Link to="/data" className="underline underline-offset-4">
          Data on this device
        </Link>
      </p>
      <p className="mt-4.5">
        <Link to="/design" className="underline underline-offset-4">
          Component gallery
        </Link>
      </p>
    </Page>
  );
}

export function NotFoundPage() {
  return (
    <Page title="Not found">
      <p>That page doesn't exist. Pick a section from the menu.</p>
    </Page>
  );
}
