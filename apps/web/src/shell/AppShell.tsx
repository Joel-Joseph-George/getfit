import { Fragment, useEffect } from "react";
import { Link, Outlet, useLocation, useMatches } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { useSlowDb } from "../data/db-slow.ts";
import { useUpdateOnNewPage } from "../lib/app-update.ts";
import { rememberPage } from "../lib/last-page.ts";
import lockupUrl from "./gritleaf-lockup-horizontal-reversed.svg";
import symbolUrl from "./gritleaf-symbol-small.svg";
import { NavIcon } from "./nav-icon.tsx";
import { isUnder, NAV_ITEMS, type NavPath } from "./nav-items.ts";
import { useSync } from "./sync.tsx";
import { useOnlineStatus } from "./useOnlineStatus.ts";

function OfflineBadge() {
  const online = useOnlineStatus();
  // Always rendered so screen readers hear the change; empty while online.
  return (
    <span role="status" className="offline-badge" data-testid="offline-badge" hidden={online}>
      {online ? "" : "Offline"}
    </span>
  );
}

// On phones it leaves room for the symbol on the right.
const NOTICE = "mb-4 border border-line bg-surface p-3 max-md:mr-11";

/** After an update, a sleeping tab with the old version can hold up the user's data. */
function OtherTabNotice() {
  const slow = useSlowDb();
  return (
    <div role="status" className={slow ? NOTICE : undefined}>
      {slow && (
        <p className="m-0">
          Opening your data is taking long. If Gritleaf is open in other tabs, close them.
        </p>
      )}
    </div>
  );
}

/** Another device changed something while this page was in use. */
function NewsNotice() {
  const { hasNews, showNews } = useSync();
  // Always rendered so screen readers hear the change.
  return (
    <div role="status" className={hasNews ? NOTICE : undefined}>
      {hasNews && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="m-0">New data arrived from your other device.</p>
          <Button variant="secondary" onClick={showNews}>
            Show it
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Layout for every page: a dark left rail with the Gritleaf lockup on tablet and
 * laptop, the symbol beside the page title plus bottom tabs on phones (CSS decides which shows).
 */
export function AppShell() {
  const path = useLocation({ select: (location) => location.pathname });
  useUpdateOnNewPage(path);
  const page = useMatches({ select: (matches) => matches.at(-1)?.fullPath });
  useEffect(() => rememberPage(page), [page]);
  const { version, newsSeen } = useSync();
  useEffect(newsSeen, [path, newsSeen]);
  // The router marks the page itself and what's under its address.
  const current = (to: NavPath) =>
    isUnder(to, path) ? ({ "aria-current": "page" } as const) : undefined;
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="topbar">
        <OfflineBadge />
        <span
          className="topbar-symbol"
          role="img"
          aria-label="Gritleaf"
          style={{ maskImage: `url("${symbolUrl}")`, WebkitMaskImage: `url("${symbolUrl}")` }}
        />
      </header>

      <nav className="rail" aria-label="Main">
        <img className="rail-lockup" src={lockupUrl} alt="Gritleaf" width={150} height={56} />
        <ul>
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="rail-link" {...current(item.to)}>
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="rail-footer">
          <OfflineBadge />
        </div>
      </nav>

      <main id="main" className="main" tabIndex={-1}>
        <OtherTabNotice />
        <NewsNotice />
        {/* A new version opens the page again, so it reads its data again. */}
        <Fragment key={version}>
          <Outlet />
        </Fragment>
      </main>

      <nav className="tabs" aria-label="Main">
        <ul>
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="tab-link" {...current(item.to)}>
                <NavIcon to={item.to} />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
