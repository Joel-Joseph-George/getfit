import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import { Chevron } from "../components/ui/chevron.tsx";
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

const SETTINGS = [
  { to: "/profile", label: "Profile and targets" },
  { to: "/data", label: "Data on this device" },
  { to: "/privacy", label: "Privacy" },
  { to: "/design", label: "Component gallery" },
] as const;

const ROW = "flex min-h-14 items-center justify-between gap-3 px-3.5";

export function FriendsPage() {
  const { user } = useAuth();
  return (
    <section className="page flex max-w-xl flex-col gap-4.5" aria-labelledby="page-title">
      <h1 id="page-title" className="page-title mb-0">
        Friends
      </h1>
      <p className="m-0 border border-dashed border-line-strong p-3.5">
        Your friend group will live here.
      </p>
      {/* Settings get their own screen later; they live here until then. */}
      <div>
        <h2 className="m-0 mb-2 font-head text-row-lg font-bold uppercase">Settings</h2>
        <div className="border border-line bg-surface">
          <div className={ROW}>
            <span className="min-w-0 break-words text-muted" data-testid="signed-in-as">
              {user ? `Signed in as ${user.name}` : "Not signed in"}
            </span>
            <Link
              to="/account"
              className="inline-flex min-h-tap shrink-0 items-center font-semibold underline underline-offset-4"
            >
              {user ? "Account" : "Sign in"}
            </Link>
          </div>
          <div className="border-t border-line px-3.5 py-3">
            <ThemeSwitcher />
          </div>
          <ul className="m-0 list-none p-0">
            {SETTINGS.map((s) => (
              <li key={s.to} className="border-t border-line">
                <Link to={s.to} className={ROW}>
                  {s.label}
                  <Chevron className="size-5 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function NotFoundPage() {
  return (
    <Page title="Not found">
      <p>That page doesn't exist. Pick a section from the menu.</p>
    </Page>
  );
}
