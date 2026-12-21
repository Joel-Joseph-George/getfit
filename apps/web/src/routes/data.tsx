import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { SearchHit } from "@getfit/catalog";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { loadCatalog, type CatalogState } from "../data/catalog-loader.ts";
import { getDb, type GritleafDB, type WeightEntry } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";

/**
 * "Data on this device" (#22): a plain check that the local data layer works.
 * Shows the catalog status and offline search, a minimal weight-entry CRUD and
 * the number of changes waiting to sync. The real food and weight screens
 * replace the CRUD later (#28, #31).
 */

const today = () => new Date().toISOString().slice(0, 10);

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
        <CardTitle>Catalog</CardTitle>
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

function WeightCard({ db, onChange }: { db: GritleafDB; onChange: () => void }) {
  const repo = useMemo(() => createRepo(db, "weight_entry"), [db]);
  const [rows, setRows] = useState<WeightEntry[]>([]);
  const [date, setDate] = useState(today);
  const [weight, setWeight] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setRows(await repo.list());
    onChange();
  }, [repo, onChange]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const weight_kg = Number(weight);
    if (!date || !(weight_kg > 0)) return;
    if (editing) await repo.update(editing, { date, weight_kg });
    else await repo.add({ date, weight_kg });
    setEditing(null);
    setWeight("");
    await refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Weight</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="weight-date">Date</Label>
            <Input
              id="weight-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="weight-kg">Weight (kg)</Label>
            <Input
              id="weight-kg"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="1"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
          </div>
          <Button type="submit">{editing ? "Save" : "Add"}</Button>
        </form>
        <ul className="m-0 mt-3 list-none p-0" aria-label="Weight entries">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-3 border-b border-line py-1">
              <span className="grow">
                {row.date} · {row.weight_kg} kg
              </span>
              <Button
                variant="tertiary"
                aria-label={`Edit ${row.date}`}
                onClick={() => {
                  setEditing(row.id);
                  setDate(row.date);
                  setWeight(String(row.weight_kg));
                }}
              >
                Edit
              </Button>
              <Button
                variant="tertiary"
                aria-label={`Delete ${row.date}`}
                onClick={() => void repo.remove(row.id).then(refresh)}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function DataPage({ db = getDb(), baseUrl }: { db?: GritleafDB; baseUrl?: string }) {
  const [catalog, setCatalog] = useState<CatalogState>({ status: "loading" });
  const [pending, setPending] = useState(0);

  useEffect(() => {
    let live = true;
    void loadCatalog({ db, ...(baseUrl ? { baseUrl } : {}) }).then((s) => live && setCatalog(s));
    return () => {
      live = false;
    };
  }, [db, baseUrl]);
  const countOutbox = useCallback(() => void db.outbox.count().then(setPending), [db]);

  return (
    <section className="page" aria-labelledby="page-title">
      <h1 id="page-title" className="page-title">
        Data on this device
      </h1>
      <div className="flex max-w-xl flex-col gap-4">
        <CatalogCard state={catalog} />
        <WeightCard db={db} onChange={countOutbox} />
        <p className="m-0" data-testid="outbox-count">
          Changes waiting to sync: {pending}
        </p>
      </div>
    </section>
  );
}
