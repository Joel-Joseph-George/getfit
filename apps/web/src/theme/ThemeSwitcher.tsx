import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { isThemePreference, type ThemePreference } from "./theme.ts";
import { useTheme } from "./ThemeProvider.tsx";

const LABELS: Record<ThemePreference, string> = { light: "Light", dark: "Dark", system: "System" };

/** Light · Dark · System. The choice is saved and survives a reload. */
export function ThemeSwitcher({ id = "theme" }: { id?: string }) {
  const { preference, setPreference } = useTheme();
  return (
    <div>
      <p id={`${id}-label`} className="m-0 mb-1.5 text-secondary text-muted">
        Theme
      </p>
      <Segmented
        aria-labelledby={`${id}-label`}
        value={preference}
        // Radix sends "" when the chosen item is pressed again; keep the choice.
        onValueChange={(v) => isThemePreference(v) && setPreference(v)}
        data-testid="theme-switcher"
      >
        {(Object.keys(LABELS) as ThemePreference[]).map((p) => (
          <SegmentedItem key={p} value={p} className="font-body text-body">
            {LABELS[p]}
          </SegmentedItem>
        ))}
      </Segmented>
    </div>
  );
}
