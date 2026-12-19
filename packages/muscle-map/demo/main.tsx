import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MuscleMap, VIEWS } from "../src/index.ts";

/** A few exercises with their catalog muscles (ex:barbell-bench-press-medium-grip, …). */
const EXERCISES = {
  bench: {
    label: "Bench press",
    primary: ["muscle:chest"],
    secondary: ["muscle:shoulders", "muscle:triceps"],
  },
  squat: {
    label: "Barbell squat",
    primary: ["muscle:quadriceps"],
    secondary: ["muscle:calves", "muscle:glutes", "muscle:hamstrings", "muscle:lower-back"],
  },
  pullup: {
    label: "Pull-up",
    primary: ["muscle:lats"],
    secondary: ["muscle:biceps", "muscle:middle-back"],
  },
  hipAbduction: { label: "Hip abduction", primary: ["muscle:abductors"], secondary: [] },
} as const;

/** Sample week: sets per muscle. */
const WEEK = {
  "muscle:chest": 12,
  "muscle:triceps": 8,
  "muscle:shoulders": 6,
  "muscle:quadriceps": 10,
  "muscle:lats": 9,
  "muscle:glutes": 3,
  "muscle:abdominals": 2,
};

type Key = keyof typeof EXERCISES | "week";

function Demo() {
  const [key, setKey] = useState<Key>("bench");
  const [dark, setDark] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  return (
    <main>
      <h1>Muscle map</h1>
      <div className="controls">
        <label>
          Show{" "}
          <select value={key} onChange={(e) => setKey(e.target.value as Key)}>
            {Object.entries(EXERCISES).map(([k, e]) => (
              <option key={k} value={k}>
                {e.label}
              </option>
            ))}
            <option value="week">This week (heat map)</option>
          </select>
        </label>
        <button type="button" aria-pressed={dark} onClick={() => setDark(!dark)}>
          Dark theme
        </button>
      </div>
      <div className="maps">
        {VIEWS.map((view) =>
          key === "week" ? (
            <MuscleMap key={view} view={view} heat={WEEK} />
          ) : (
            <MuscleMap
              key={view}
              view={view}
              primary={EXERCISES[key].primary}
              secondary={EXERCISES[key].secondary}
            />
          ),
        )}
      </div>
      <p>
        Strong colour = primary muscle; soft colour = secondary. In the heat map, the stronger the
        colour, the more sets.
      </p>
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("#root missing");
createRoot(root).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
