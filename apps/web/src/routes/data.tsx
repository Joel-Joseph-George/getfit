import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import type { SearchHit } from "@getfit/catalog";
import { useLocation } from "@tanstack/react-router";
import { useAuth } from "../auth/auth.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import {
  BackupError,
  countRows,
  createBackup,
  csvFile,
  deleteUserData,
  jsonFile,
  parseBackup,
  restoreBackup,
} from "../data/backup.ts";
import { loadCatalog, type CatalogState } from "../data/catalog-loader.ts";
import { DRAFT_KEY } from "../data/feedback.ts";
import { getDb, type GritleafDB } from "../data/db.ts";
import { isoDate } from "../lib/dates.ts";
import { download } from "../lib/download.ts";
import { GYM_MODE_KEY } from "../lib/gym-mode.ts";
import { PLATES_KEY } from "../lib/plates.ts";
import { REST_KEY } from "../lib/rest.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useSettled } from "../lib/use-settled.ts";
import { THEME_STORAGE_KEY } from "../theme/theme.ts";
import { InstallCard, KeepDataCard, useKeepState } from "./device-cards.tsx";
import { plural } from "./workout-common.tsx";
import { SettingsTitle } from "./settings-title.tsx";

/**
 * "Data on this device": the library's status and offline search (#22), and the
 * user's own data: export, restore and delete (#33), keeping it, installing (#41).
 */

function CatalogCard({ state }: { state: CatalogState }) {
  const [query, setQuery] = useState("");
  const [size, setSize] = useState(state.status === "ready" ? state.size : 0);
  useEffect(() => {
    if (state.status !== "ready") return;
    setSize(state.size);
    // Lazy chunks join the index in the background.
    void state.lazy.then(() => setSize(state.search.size));
  }, [state]);
  const hits: SearchHit[] = useMemo(
    () =>
      state.status === "ready" && query.trim() ? state.search.search(query, { limit: 10 }) : [],
    [state, query],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Food and exercise library</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="m-0" data-testid="catalog-status" role="status">
          {state.status === "loading" && "Loading catalog…"}
          {state.status === "error" && state.message}
          {state.status === "ready" &&
            `Version ${state.version} · ${size} items · ${
              state.from === "network" ? "up to date" : "saved on this device"
            }`}
        </p>
        {state.status === "ready" && (
          <div className="mt-3">
            <Label htmlFor="catalog-search">Search foods and exercises</Label>
            <Input
              id="catalog-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <ul className="m-0 mt-2 list-none p-0" aria-label="Search results">
              {hits.map((hit) => (
                <li key={hit.id} className="border-b border-line py-2">
                  {hit.name} <span className="muted">· {hit.kind}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Save everything as files, or bring a backup back. */
function BackupCard({
  db,
  now,
  onChange,
}: {
  db: GritleafDB;
  now: () => Date;
  onChange: () => void;
}) {
  const { user } = useAuth();
  const { run, error, setError, busy } = useAction();
  const [done, setDone] = useState<string>();
  const picker = useRef<HTMLInputElement>(null);

  const save = (kind: "json" | "csv") => {
    setDone(undefined);
    void run(async () => {
      const at = now();
      const backup = await createBackup(db, at);
      const rows = countRows(backup);
      if (rows === 0) return setDone("There's nothing to export yet.");
      if (kind === "json") download(jsonFile(backup), `gritleaf-${isoDate(at)}.json`);
      else download(csvFile(backup), `gritleaf-${isoDate(at)}-csv.zip`);
      setDone(`Exported ${plural(rows, "record")}.`);
    }, "The export didn't work. Try again.");
  };

  async function restore(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setDone(undefined);
    let problem: string | undefined;
    await run(async () => {
      try {
        const changed = await restoreBackup(db, parseBackup(await file.text()), { now });
        setDone(
          changed > 0
            ? `Restored ${plural(changed, "record")}.`
            : "Everything in that backup is already here.",
        );
        onChange();
      } catch (cause) {
        if (!(cause instanceof BackupError)) throw cause;
        problem = cause.message;
      }
    }, "The backup wasn't restored. Try again.");
    if (problem) setError(problem);
    // So choosing the same file again still counts as a change.
    input.value = "";
  }

  return (
    <Card role="group" aria-label="Your data">
      <CardHeader>
        <CardTitle>Your data</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0">
          {user
            ? "What you log is on this device and in your account. An export is a copy to keep yourself."
            : "Everything you log is only on this device. Export it now and then to keep a copy."}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button disabled={busy} onClick={() => save("json")}>
            Export backup
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => save("csv")}>
            Export for spreadsheets
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => picker.current?.click()}>
            Restore backup
          </Button>
          <input
            ref={picker}
            type="file"
            accept=".json,application/json"
            aria-label="Backup file"
            className="hidden"
            onChange={(e) => void restore(e)}
          />
        </div>
        <p className="m-0 text-secondary text-muted">
          The backup is one JSON file that can be restored here. The spreadsheet export is a ZIP
          with a CSV file for each kind of data.
        </p>
        <p className="m-0 font-semibold empty:hidden" role="status" data-testid="backup-status">
          {done}
        </p>
        <ErrorText>{error}</ErrorText>
      </CardContent>
    </Card>
  );
}

function forget(key: string) {
  try {
    globalThis.localStorage.removeItem(key);
  } catch {
    // Storage can throw (private mode): then nothing was saved there either.
  }
}

/** Wipe the user's data, after a clear yes. */
function DeleteCard({ db, onDeleted }: { db: GritleafDB; onDeleted: () => void }) {
  const { user } = useAuth();
  const { run, error, setError, busy } = useAction();
  const [asking, setAsking] = useState(false);
  const wipe = () =>
    void run(async () => {
      await deleteUserData(db);
      for (const key of [THEME_STORAGE_KEY, GYM_MODE_KEY, REST_KEY, PLATES_KEY, DRAFT_KEY])
        forget(key);
      onDeleted();
    }, "Nothing was deleted. Try again.");
  return (
    <Card role="group" aria-label="Delete your data">
      <CardHeader>
        <CardTitle>Delete your data</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="m-0">Clears everything you've logged from this device.</p>
        <div>
          <Button
            variant="secondary"
            onClick={() => {
              setError(undefined);
              setAsking(true);
            }}
          >
            Delete my data
          </Button>
        </div>
      </CardContent>
      <Sheet open={asking} onOpenChange={setAsking}>
        <SheetContent
          title="Delete everything?"
          description="This can't be undone."
          footer={
            <>
              <Button className="flex-1" onClick={() => setAsking(false)}>
                Keep my data
              </Button>
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={wipe}>
                Delete everything
              </Button>
            </>
          }
        >
          <p className="m-0">
            Your profile, food diary, workouts, weight, measurements, and your own foods, recipes
            and exercises will be gone from this device.{" "}
            {user
              ? "Your account keeps its copy, so while you're signed in it all comes back. To keep it off this device, sign out first. To delete the account's copy, delete your account."
              : "Export a backup first if you might want them again."}
          </p>
          <ErrorText>{error}</ErrorText>
        </SheetContent>
      </Sheet>
    </Card>
  );
}

export function DataPage({
  db = getDb(),
  baseUrl,
  now = () => new Date(),
  // A full load, so nothing already read into memory is left behind.
  onDeleted = () => window.location.assign("/"),
}: {
  db?: GritleafDB;
  baseUrl?: string;
  now?: () => Date;
  onDeleted?: () => void;
}) {
  const [catalog, setCatalog] = useState<CatalogState>({ status: "loading" });
  const [pending, setPending] = useState<number>();
  // "Show me how" in the rest of the app links to /data#install.
  const stepsFirst = useLocation({ select: (l) => l.hash }) === "install";
  const keep = useKeepState();
  const settled = useSettled(keep[0] !== undefined && pending !== undefined);

  useEffect(() => {
    let live = true;
    void loadCatalog({ db, ...(baseUrl ? { baseUrl } : {}) }).then((s) => live && setCatalog(s));
    return () => {
      live = false;
    };
  }, [db, baseUrl]);
  const countOutbox = useCallback(() => {
    db.outbox.count().then(setPending, (cause: unknown) => {
      console.error("Counting changes failed", cause);
    });
  }, [db]);
  useEffect(countOutbox, [countOutbox]);

  return (
    <section className="page" aria-labelledby="page-title">
      <SettingsTitle>Data on this device</SettingsTitle>
      <div className="flex max-w-xl flex-col gap-4">
        {settled && (
          <>
            {stepsFirst && <InstallCard />}
            <BackupCard db={db} now={now} onChange={countOutbox} />
            <KeepDataCard keep={keep} />
            {!stepsFirst && <InstallCard />}
            <DeleteCard db={db} onDeleted={onDeleted} />
            <p className="m-0" data-testid="outbox-count">
              Changes waiting to sync: {pending ?? "–"}
            </p>
            {/* Last, as it grows when the library is there. */}
            <CatalogCard state={catalog} />
          </>
        )}
      </div>
    </section>
  );
}
