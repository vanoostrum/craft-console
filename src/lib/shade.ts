/** What the phase mix bar shows: cost per phase, or craft time per phase. */
export type ShadeBy = "cost" | "time";

/** Read `?shade=`. Only the exact value `time` gives `time`; a repeated parameter uses its first value. */
export function shadeBy(value: string | string[] | undefined): ShadeBy {
  return (Array.isArray(value) ? value[0] : value) === "time" ? "time" : "cost";
}

/** A shaded cell: its cost, and its craft time or null without time data. Null: an empty cell. */
type ShadedCell = { cost: number; workSeconds: number | null } | null;

/** The largest of these cells by cost and by craft time; 0 for no cells. */
export function largestCell(cells: readonly ShadedCell[]): {
  cost: number;
  workSeconds: number;
} {
  return {
    cost: Math.max(0, ...cells.map((c) => c?.cost ?? 0)),
    workSeconds: Math.max(0, ...cells.map((c) => c?.workSeconds ?? 0)),
  };
}
