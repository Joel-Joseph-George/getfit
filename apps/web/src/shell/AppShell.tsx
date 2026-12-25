import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { useUpdateOnNewPage } from "../lib/app-update.ts";
import lockupUrl from "./gritleaf-lockup-horizontal-reversed.svg";
import symbolUrl from "./gritleaf-symbol-small.svg";
import { NAV_ITEMS } from "./nav-items.ts";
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

/**
 * Layout for every page: a dark left rail with the Gritleaf lockup on tablet and
 * laptop, a slim top bar plus bottom tabs on phones (CSS decides which shows).
 */
export function AppShell() {
  useUpdateOnNewPage(useLocation({ select: (location) => location.pathname }));
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="topbar">
        <span
          className="topbar-symbol"
          role="img"
          aria-label="Gritleaf"
          style={{ maskImage: `url("${symbolUrl}")`, WebkitMaskImage: `url("${symbolUrl}")` }}
        />
        <OfflineBadge />
      </header>

      <nav className="rail" aria-label="Main">
        <img className="rail-lockup" src={lockupUrl} alt="Gritleaf" width={150} height={56} />
        <ul>
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="rail-link">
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
        <Outlet />
      </main>

      <nav className="tabs" aria-label="Main">
        <ul>
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="tab-link">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
