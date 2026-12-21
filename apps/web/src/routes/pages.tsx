import type { ReactNode } from "react";
import { useAuth } from "../auth/auth.tsx";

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
    </Page>
  );
}

export function GymPage() {
  return (
    <Page title="Gym">
      <p>Workouts, sets and Gym mode will live here.</p>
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
