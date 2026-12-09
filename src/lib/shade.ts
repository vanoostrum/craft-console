import type { ShadeBy } from "./search-params";

/** How a page names what it shades by. */
export const SHADE_LABEL: Record<ShadeBy, string> = {
  cost: "cost",
  time: "craft time",
};

/** A shaded cell: its cost, and its craft time or null without time data. Null: an empty cell. */
type ShadedCell = { cost: number; workSeconds: number | null } | null;

/** The largest cell by cost and by craft time. */
type Largest = { cost: number; workSeconds: number };

/** The largest of these cells by cost and by craft time; 0 for no cells. */
export function largestCell(cells: readonly ShadedCell[]): Largest {
  return {
    cost: Math.max(0, ...cells.map((c) => c?.cost ?? 0)),
    workSeconds: Math.max(0, ...cells.map((c) => c?.workSeconds ?? 0)),
  };
}

/** The shade step 1 to 5 of a cell value, relative to the largest; null for no value, 0, or no largest. */
export function shadeStep(
  value: number | null,
  largest: number,
): 1 | 2 | 3 | 4 | 5 | null {
  if (value === null || !(value > 0) || !(largest > 0)) return null;
  return Math.min(5, Math.max(1, Math.ceil((5 * value) / largest))) as
    1 | 2 | 3 | 4 | 5;
}

/** The shade class `c1` to `c5` of a cell, by cost or by craft time against the largest; null for no shade. */
export function shadeClass(
  cell: ShadedCell,
  largest: Largest,
  shade: ShadeBy,
): string | null {
  const key = shade === "cost" ? "cost" : "workSeconds";
  const step = shadeStep(cell === null ? null : cell[key], largest[key]);
  return step === null ? null : `c${step}`;
}
