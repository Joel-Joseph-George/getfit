import "@fontsource/anek-malayalam/malayalam-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow-condensed/latin-600.css";
import { useState, type ReactNode } from "react";
import { Bar } from "../components/ui/bar.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Chip } from "../components/ui/chip.tsx";
import { Input, Label, SectionLabel } from "../components/ui/input.tsx";
import { LineChart } from "../components/ui/line-chart.tsx";
import { Ring } from "../components/ui/ring.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent, SheetTrigger } from "../components/ui/sheet.tsx";
import { Stepper } from "../components/ui/stepper.tsx";
import { Switch } from "../components/ui/switch.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs.tsx";
import { shortDate } from "../lib/dates.ts";
import { ThemeScope, useTheme } from "../theme/ThemeProvider.tsx";
import { ThemeSwitcher } from "../theme/ThemeSwitcher.tsx";
import type { ThemeName } from "../theme/theme.ts";

// Every component in every theme (issue #21). Numbers here are placeholders that
// show the components; they are not nutrition facts (none are needed to show a bar).

export const GALLERY_THEMES = ["light", "dark", "gym"] as const satisfies readonly ThemeName[];
export type GalleryTheme = (typeof GALLERY_THEMES)[number];

const THEME_LABELS: Record<GalleryTheme, string> = { light: "Light", dark: "Dark", gym: "Gym" };

const FRACTIONS = ["¼", "½", "1", "1½", "2"] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = `gallery-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="border-t border-line py-4.5">
      <h2 id={id} className="m-0 mb-3 text-label font-medium uppercase tracking-[0.1em] text-muted">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Swatches() {
  const tokens = [
    ["bg", "bg-bg"],
    ["surface", "bg-surface"],
    ["raised", "bg-raised"],
    ["line", "bg-line"],
    ["line-strong", "bg-line-strong"],
    ["text", "bg-text"],
    ["muted", "bg-muted"],
    ["signal", "bg-signal"],
  ] as const;
  return (
    <ul className="m-0 grid list-none grid-cols-4 gap-2 p-0 md:grid-cols-8">
      {tokens.map(([name, cls]) => (
        <li key={name} className="text-secondary">
          <span className={`block h-10 border border-line ${cls}`} />
          {name}
        </li>
      ))}
    </ul>
  );
}

export function GalleryContent() {
  const [fraction, setFraction] = useState<string>("½");
  const [unit, setUnit] = useState("serving");
  const [kg, setKg] = useState(26);
  const [reminder, setReminder] = useState(false);
  const [macro, setMacro] = useState(true);

  return (
    <div className="pb-4.5">
      <Section title="Type">
        <p className="m-0 font-head text-title font-bold uppercase md:text-title-lg">
          Screen title
        </p>
        <p className="m-0 font-head text-card-title font-bold uppercase md:text-card-title-lg">
          Card title
        </p>
        <p className="tabular m-0 font-head text-hero font-bold md:text-hero-lg">500</p>
        <p className="tabular m-0 font-head text-row font-semibold">583 / 650</p>
        <p className="m-0 text-body">Body text in Barlow.</p>
        <p className="m-0 text-secondary text-muted">Secondary text, muted.</p>
        <SectionLabel>Section label</SectionLabel>
        <p className="m-0 text-body">
          Palappam{" "}
          <span lang="ml" className="font-ml">
            പാലപ്പം
          </span>
        </p>
      </Section>

      <Section title="Colours">
        <Swatches />
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button>+ Add</Button>
          <Button variant="secondary">+ Add</Button>
          <Button variant="tertiary">Edit meal slots</Button>
          <Button variant="primary" disabled>
            Save
          </Button>
        </div>
        <Button size="lg" className="mt-3 w-full">
          Done · set 3
        </Button>
      </Section>

      <Section title="Chips">
        <div className="flex flex-wrap gap-2">
          <Chip>custom</Chip>
          <Chip>new</Chip>
          <Chip>USDA</Chip>
          <Chip>INDB</Chip>
          <Chip>Kerala recipe</Chip>
        </div>
      </Section>

      <Section title="Bars">
        <div className="grid gap-3">
          <Bar label="Under goal" value={45} goal={100} />
          <Bar label="Over goal" value={110} goal={100} />
          <Bar label="Tile bar, goal met" value={30} goal={30} size="sm" met />
          <Bar label="Table bar" value={70} goal={100} size="lg" />
        </div>
      </Section>

      <Section title="Ring">
        <div data-theme="dark" className="flex flex-wrap gap-4.5 bg-raised p-3.5 text-text">
          <Ring value={1400} goal={2000} label="1,400 of 2,000 kcal">
            <strong className="tabular font-head text-ring-value">1,400</strong>
            <span className="text-secondary text-muted">of 2,000 kcal</span>
          </Ring>
          <Ring value={2300} goal={2000} label="2,300 of 2,000 kcal">
            <strong className="tabular font-head text-ring-value">2,300</strong>
            <span className="text-secondary text-muted">of 2,000 kcal</span>
          </Ring>
        </div>
      </Section>

      <Section title="Line chart">
        <LineChart
          label="Example chart"
          points={[
            { date: "2026-12-01", value: 78.4 },
            { date: "2026-12-08", value: 77.4 },
            { date: "2026-12-14", value: 77.8 },
            { date: "2026-12-21", value: 77 },
          ]}
          trend={[
            { date: "2026-12-01", value: 78.4 },
            { date: "2026-12-08", value: 77.9 },
            { date: "2026-12-14", value: 77.6 },
            { date: "2026-12-21", value: 77.4 },
          ]}
          trendLabel="7-day average"
          valueLabel="Each day"
          from="2026-12-01"
          to="2026-12-21"
          format={(n) => `${n} kg`}
          formatDate={(d) => shortDate(d, "2026-12-21")}
        />
      </Section>

      <Section title="Cards">
        <div className="grid gap-2 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>
                Brunch <Chip className="ml-1 align-middle font-body normal-case">custom</Chip>
              </CardTitle>
              <span className="tabular font-head text-row-lg font-bold">
                60 <span className="text-body text-muted">/ 100</span>
              </span>
            </CardHeader>
            <CardContent>
              <Bar label="Brunch" value={60} goal={100} />
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-body">In progress</span>
                <Button variant="secondary">+ Add</Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Lunch</CardTitle>
              <span className="tabular font-head text-row-lg font-bold">110 / 100</span>
            </CardHeader>
            <CardContent>
              <Bar label="Lunch" value={110} goal={100} />
              <p className="m-0 mt-3 text-body">
                <strong>10 over</strong>
              </p>
            </CardContent>
          </Card>
          <Card state="skipped">
            <CardHeader>
              <p className="m-0 text-body text-muted">
                <span className="font-head text-card-title font-bold uppercase">Evening snack</span>{" "}
                · skipped · 0 / 100
              </p>
              <Button variant="tertiary">Undo</Button>
            </CardHeader>
          </Card>
          <Card state="next">
            <CardHeader>
              <CardTitle>Dinner</CardTitle>
              <span className="tabular font-head text-row-lg font-bold">0 / 100</span>
            </CardHeader>
            <CardContent>
              <Bar label="Dinner" value={0} goal={100} />
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-body text-muted">Nothing yet · usual time</span>
                <Button>+ Add</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section title="Form">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="gallery-name">Name</Label>
            <Input id="gallery-name" defaultValue="Brunch" />
          </div>
          <div className="grid gap-3">
            <label className="flex items-center justify-between gap-3 text-body">
              Macro split · optional
              <Switch checked={macro} onCheckedChange={setMacro} aria-label="Macro split" />
            </label>
            <label className="flex items-center justify-between gap-3 text-body">
              Remind me
              <Switch checked={reminder} onCheckedChange={setReminder} aria-label="Remind me" />
            </label>
          </div>
        </div>
      </Section>

      <Section title="Choices">
        <Segmented
          aria-label="Unit"
          value={unit}
          onValueChange={(v) => v && setUnit(v)}
          className="mb-3"
        >
          <SegmentedItem value="serving">serving</SegmentedItem>
          <SegmentedItem value="grams">grams</SegmentedItem>
        </Segmented>
        <Segmented
          aria-label="How much"
          value={fraction}
          onValueChange={(v) => v && setFraction(v)}
          className="grid grid-cols-5"
        >
          {FRACTIONS.map((f) => (
            <SegmentedItem key={f} value={f}>
              {f}
            </SegmentedItem>
          ))}
        </Segmented>
      </Section>

      <Section title="Stepper">
        <Stepper label="kg" unit="kg" value={kg} onChange={setKg} step={2} min={0} max={500} />
      </Section>

      <Section title="Tabs">
        <Tabs defaultValue="results">
          <TabsList aria-label="Search results">
            <TabsTrigger value="results">Results</TabsTrigger>
            <TabsTrigger value="recent">Recent</TabsTrigger>
            <TabsTrigger value="frequent">Frequent</TabsTrigger>
            <TabsTrigger value="meals">My meals</TabsTrigger>
          </TabsList>
          <TabsContent value="results">Search results show here.</TabsContent>
          <TabsContent value="recent">Recently logged foods.</TabsContent>
          <TabsContent value="frequent">Foods you log most.</TabsContent>
          <TabsContent value="meals">Meals you saved.</TabsContent>
        </Tabs>
      </Section>

      <Section title="Bottom sheet">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="secondary">Open sheet</Button>
          </SheetTrigger>
          <SheetContent
            title="Set type"
            description="Pick a type for this set"
            footer={<Button className="flex-1">Save</Button>}
          >
            <p className="m-0 text-body">Sheet content goes here.</p>
          </SheetContent>
        </Sheet>
      </Section>
    </div>
  );
}

/** /design: the component gallery. Preview a theme without changing the app's own. */
export function GalleryPage() {
  const { theme: appTheme } = useTheme();
  const [preview, setPreview] = useState<GalleryTheme>(appTheme);
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className="page-title">
        Components
      </h1>
      <div className="mb-4.5 grid gap-4 md:grid-cols-2">
        <ThemeSwitcher id="app-theme" />
        <div>
          <p id="preview-label" className="m-0 mb-1.5 text-secondary text-muted">
            Preview
          </p>
          <Segmented
            aria-labelledby="preview-label"
            value={preview}
            onValueChange={(v) => v && setPreview(v as GalleryTheme)}
            data-testid="gallery-preview"
          >
            {GALLERY_THEMES.map((t) => (
              <SegmentedItem key={t} value={t} className="font-body text-body">
                {THEME_LABELS[t]}
              </SegmentedItem>
            ))}
          </Segmented>
        </div>
      </div>
      <ThemeScope theme={preview} className="-mx-4 px-4 md:-mx-8 md:px-8">
        <div data-testid="gallery" data-gallery-theme={preview}>
          <GalleryContent />
        </div>
      </ThemeScope>
    </section>
  );
}
