/**
 * Spot-check report for a built catalog: energy that doesn't match the macros,
 * missing macros, implausible values and nutrient coverage per source.
 *
 * Nothing here changes data. Every flagged food must get a reason from the
 * rules below; anything without one is "unexplained" and fails the build, so a
 * new import with a bad row can't slip into a bundle unnoticed.
 */
import { kcalFromMacros, kcalIsConsistent, type Catalog, type Food } from "@getfit/catalog";

export interface Flagged {
  id: string;
  name: string;
  source: string;
  /** Why this row is acceptable as published; undefined = unexplained (fails the build). */
  reason: string | undefined;
}

export interface KcalException extends Flagged {
  kcal: number;
  /** 4P + 4C + 9F (no fibre). */
  implied: number;
}

export interface Outlier extends Flagged {
  problem: string;
}

export interface SourceCoverage {
  source: string;
  foods: number;
  noFibre: number;
  noSugar: number;
  noSodium: number;
  noPortions: number;
}

export interface SpotCheckReport {
  foods: number;
  exercises: number;
  kcalExceptions: KcalException[];
  missingMacros: Flagged[];
  outliers: Outlier[];
  coverage: SourceCoverage[];
}

const ALCOHOL =
  /\b(alcoholic|liquor|liqueur|wine|beer|ale|lager|cocktails?|whiske?y|vodka|rum|gin|brandy|tequila|scotch|sake|cordial|margarita|daiquiri|martini|sangria|mimosa|bloody mary|cosmopolitan|pina colada|mojito|mai tai|manhattan|long island|screwdriver|gimlet|mint julep|sours?|hot toddy|zombie|tom collins|cooler|eggnog|irish coffee|black russian|white russian|grasshopper|rusty nail|salty dog|fuzzy navel|kamikaze|creme de menthe|hard cider|vanilla extract)\b/i;
const ORGANIC_ACID = /\b(vinegar|lemon, juice|lime, juice)\b/i;
const SWEETENER =
  /\b(sugar substitute|sweetener|sorbitol|xylitol|erythritol|sugar[- ]free|aspartame|saccharin|low calorie|reduced calorie|diet)\b/i;
const SEAWEED = /\b(seaweed|agar|kelp|spirulina|nori|wakame|kombu|irishmoss|laver)\b/i;
const SOLUBLE_FIBRE = /\b(pectin|gums)\b/i;
const MINERAL = /\b(leavening agents|baking powder)\b/i;

export const REASONS = {
  alcohol: "Alcohol gives energy (7 kcal/g) that has no field in the schema.",
  organicAcid: "Organic acids (acetic, citric) give energy that is not a macro field.",
  fibreAt4: "The source counts fibre at 4 kcal/g (energy from total carbohydrate by difference).",
  mineral: "Leavening salts: carbohydrate by difference includes minerals that give no energy.",
  sweetener: "Sugar alcohols and sweeteners have their own energy factors.",
  seaweed: "Seaweed carbohydrate is mostly indigestible; the source uses reduced energy factors.",
  solubleFibre: "Energy comes from soluble fibre, which is not a macro field.",
  lowEnergy: "Low-energy food: the gap is at most 15 kcal per 100 g (organic acids, rounding).",
  indb: "INDB stated energy kept as published; gaps up to 40% are allowed (data/catalog/README.md, INDB exclusions).",
  usda: "USDA energy uses food-specific Atwater factors; gap at most 35%.",
  ifct: "IFCT published value kept (data/catalog/README.md, Corrections to source data).",
} as const;

/** Rows checked by hand whose stated energy no rule explains; kept as published. */
export const REVIEWED_KCAL: Readonly<Record<string, string>> = {
  "food:usda:168581":
    "Dried fungus that is 70% fibre: USDA's fibre energy factor here lies between 2 and 4 kcal/g.",
  "food:usda:172243":
    "USDA lists 0 g fat for this seasoning mix; kept as published (no other sourced value).",
  "food:usda:173858":
    "USDA stated energy is below its own macros; kept as published (no other sourced value).",
};

const text = (f: Food) => `${f.name} ${f.category}`;

/** Why a food's stated energy may differ from 4P + 4C + 9F (± fibre); undefined if unexplained. */
export function explainKcalGap(food: Food): string | undefined {
  const n = food.per100g;
  const implied = kcalFromMacros(n.proteinG, n.carbsG, n.fatG);
  const impliedFibre = kcalFromMacros(n.proteinG, n.carbsG, n.fatG, n.fibreG);
  const gap = Math.min(Math.abs(n.kcal - implied), Math.abs(n.kcal - impliedFibre));
  const relative = implied > 0 ? gap / implied : Infinity;
  const source = food.source.source;

  const reviewed = REVIEWED_KCAL[food.id];
  if (reviewed) return reviewed;
  if (ORGANIC_ACID.test(food.name)) return REASONS.organicAcid;
  if (ALCOHOL.test(text(food))) return REASONS.alcohol;
  if (SWEETENER.test(text(food))) return REASONS.sweetener;
  if (SEAWEED.test(text(food))) return REASONS.seaweed;
  if (SOLUBLE_FIBRE.test(food.name)) return REASONS.solubleFibre;
  if (MINERAL.test(food.name)) return REASONS.mineral;
  const impliedFibreAt4 = implied + 4 * (n.fibreG ?? 0);
  if (n.fibreG && Math.abs(n.kcal - impliedFibreAt4) / impliedFibreAt4 <= 0.15) {
    return REASONS.fibreAt4;
  }
  if (gap <= 15 && Math.max(n.kcal, implied) <= 60) return REASONS.lowEnergy;
  if (source === "indb" && relative <= 0.4) return REASONS.indb;
  if (source.startsWith("usda-") && relative <= 0.35) return REASONS.usda;
  if (source === "ifct2017" && relative <= 0.6) return REASONS.ifct;
  return undefined;
}

/** Energy per 100 g above pure fat (900 kcal) plus rounding slack. */
const MAX_KCAL = 902;
/** Table salt is 38,758 mg sodium per 100 g; nothing should exceed pure salt. */
const MAX_SODIUM_MG = 39_400;
/** A default serving above this is worth a second look. */
const MAX_DEFAULT_PORTION_KCAL = 2000;

export const OUTLIER_REASONS = {
  usdaPortion: "USDA portion is a real measure: a whole cake or a cup of oil.",
  indbWholeItem: "INDB serving unit is a whole item: a whole tandoori chicken or a whole cake.",
} as const;

/** INDB serving units that are one whole item, so a large serving is expected. */
const INDB_WHOLE_ITEM_UNITS = new Set(["chicken", "cake"]);

/** Problems with a food's values. `accepted` = why it is kept anyway; undefined fails the build. */
function findOutliers(food: Food): { problem: string; accepted: string | undefined }[] {
  const n = food.per100g;
  const out: { problem: string; accepted: string | undefined }[] = [];
  // Physically impossible: never accepted.
  if (n.kcal > MAX_KCAL) {
    out.push({ problem: `${n.kcal} kcal per 100 g is more than pure fat`, accepted: undefined });
  }
  if ((n.sodiumMg ?? 0) > MAX_SODIUM_MG) {
    out.push({
      problem: `${n.sodiumMg} mg sodium per 100 g is more than table salt`,
      accepted: undefined,
    });
  }
  const portion = food.portions.find((p) => p.isDefault);
  const portionKcal = portion ? Math.round((portion.grams * n.kcal) / 100) : 0;
  if (portion && portionKcal > MAX_DEFAULT_PORTION_KCAL) {
    const source = food.source.source;
    out.push({
      problem: `default portion "${portion.label}" (${portion.grams} g) is ${portionKcal} kcal`,
      accepted: source.startsWith("usda-")
        ? OUTLIER_REASONS.usdaPortion
        : source === "indb" && INDB_WHOLE_ITEM_UNITS.has(portion.label)
          ? OUTLIER_REASONS.indbWholeItem
          : undefined,
    });
  }
  return out;
}

const flag = (food: Food, reason: string | undefined): Flagged => ({
  id: food.id,
  name: food.name,
  source: food.source.source,
  reason,
});

export function spotCheck(catalog: Catalog): SpotCheckReport {
  const kcalExceptions: KcalException[] = [];
  const missingMacros: Flagged[] = [];
  const outliers: Outlier[] = [];
  const coverage = new Map<string, SourceCoverage>();

  for (const food of catalog.foods) {
    const n = food.per100g;
    if (!kcalIsConsistent(n.kcal, n)) {
      kcalExceptions.push({
        ...flag(food, explainKcalGap(food)),
        kcal: n.kcal,
        implied: Math.round(kcalFromMacros(n.proteinG, n.carbsG, n.fatG) * 10) / 10,
      });
    }
    if (n.kcal > 0 && n.proteinG + n.carbsG + n.fatG === 0) {
      const t = text(food);
      const reason = ALCOHOL.test(t)
        ? REASONS.alcohol
        : SOLUBLE_FIBRE.test(food.name)
          ? REASONS.solubleFibre
          : undefined;
      missingMacros.push(flag(food, reason));
    }
    for (const o of findOutliers(food))
      outliers.push({ ...flag(food, o.accepted), problem: o.problem });

    const source = food.source.source;
    const c = coverage.get(source) ?? {
      source,
      foods: 0,
      noFibre: 0,
      noSugar: 0,
      noSodium: 0,
      noPortions: 0,
    };
    c.foods++;
    if (n.fibreG === undefined) c.noFibre++;
    if (n.sugarG === undefined) c.noSugar++;
    if (n.sodiumMg === undefined) c.noSodium++;
    if (food.portions.length === 0) c.noPortions++;
    coverage.set(source, c);
  }

  return {
    foods: catalog.foods.length,
    exercises: catalog.exercises.length,
    kcalExceptions,
    missingMacros,
    outliers,
    coverage: [...coverage.values()].sort((a, b) => a.source.localeCompare(b.source)),
  };
}

/** Rows the build must reject: unexplained energy gaps, unexplained missing macros, outliers. */
export function reportProblems(report: SpotCheckReport): string[] {
  return [
    ...report.kcalExceptions
      .filter((e) => !e.reason)
      .map((e) => `${e.id} (${e.name}): ${e.kcal} kcal vs ${e.implied} from macros, unexplained`),
    ...report.missingMacros
      .filter((e) => !e.reason)
      .map((e) => `${e.id} (${e.name}): has energy but no macros, unexplained`),
    ...report.outliers.filter((e) => !e.reason).map((e) => `${e.id} (${e.name}): ${e.problem}`),
  ];
}

/** Escapes text for a Markdown table cell (backslashes first, then pipes). */
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/\|/g, "\\|");

/** Markdown version of the report, committed as data/catalog/REPORT.md. Deterministic. */
export function renderReport(report: SpotCheckReport, header: { version: number }): string {
  const lines: string[] = [
    `# Catalog spot-check report (bundle v${header.version})`,
    "",
    "Generated by `pnpm catalog:build`. Do not edit by hand.",
    "",
    `${report.foods} foods, ${report.exercises} exercises.`,
    "",
    "## Problems",
    "",
  ];
  const problems = reportProblems(report);
  lines.push(...(problems.length > 0 ? problems.map((p) => `- ${p}`) : ["None."]), "");

  lines.push(
    "## Nutrient coverage by source",
    "",
    "| Source | Foods | No fibre | No sugar | No sodium | No portions |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...report.coverage.map(
      (c) =>
        `| ${c.source} | ${c.foods} | ${c.noFibre} | ${c.noSugar} | ${c.noSodium} | ${c.noPortions} |`,
    ),
    "",
    "Fibre, sugar and sodium are optional: a missing value means the source doesn't give one.",
    "",
  );

  lines.push("## Energy but no macros", "");
  lines.push(
    ...(report.missingMacros.length > 0
      ? report.missingMacros.map((e) => `- \`${e.id}\` ${e.name} — ${e.reason ?? "UNEXPLAINED"}`)
      : ["None."]),
    "",
  );

  lines.push(
    "## Outliers",
    "",
    `Energy above ${MAX_KCAL} kcal or sodium above ${MAX_SODIUM_MG} mg per 100 g fails the build. A default serving above ${MAX_DEFAULT_PORTION_KCAL} kcal is listed here and needs a reason.`,
    "",
  );
  const outliersByReason = new Map<string, Outlier[]>();
  for (const o of report.outliers) {
    const key = o.reason ?? "UNEXPLAINED";
    outliersByReason.set(key, [...(outliersByReason.get(key) ?? []), o]);
  }
  if (outliersByReason.size === 0) lines.push("None.", "");
  for (const [reason, rows] of outliersByReason) {
    lines.push(
      `### ${reason} (${rows.length})`,
      "",
      ...rows.map((o) => `- \`${o.id}\` ${o.name}: ${o.problem}`),
      "",
    );
  }

  lines.push(
    "## kcal vs 4P + 4C + 9F",
    "",
    `${report.kcalExceptions.length} foods differ by more than 15% under both fibre conventions (fibre at 0 or 2 kcal/g). Each is kept as published, for the reason given.`,
    "",
  );
  const byReason = new Map<string, KcalException[]>();
  for (const e of report.kcalExceptions) {
    const key = e.reason ?? "UNEXPLAINED";
    byReason.set(key, [...(byReason.get(key) ?? []), e]);
  }
  for (const [reason, rows] of [...byReason].sort((a, b) => b[1].length - a[1].length)) {
    lines.push(
      `### ${reason} (${rows.length})`,
      "",
      "| Food | Source | kcal | 4P+4C+9F |",
      "| --- | --- | ---: | ---: |",
      ...rows.map(
        (e) => `| \`${e.id}\` ${escape(e.name)} | ${e.source} | ${e.kcal} | ${e.implied} |`,
      ),
      "",
    );
  }
  return `${lines.join("\n").trimEnd()}\n`;
}
