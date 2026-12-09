import type { AttributedSegment } from "./attribution";
import { isPlanTitle } from "./brief";
import { PHASES, type Phase } from "./cost";
import { byKey, byText } from "./order";
import type { Ticket } from "./readers";
import {
  mergeSums,
  perPhase,
  phaseSums,
  waitSeconds,
  workSeconds,
  type SegmentSum,
} from "./segment-sums";
import { largestCell } from "./shade";

/** One phase cell: null when no segment has that phase. `workSeconds` is null when none of its segments has time data. */
export type Cell = { cost: number; workSeconds: number | null } | null;

export type Sums = {
  cells: Record<Phase, Cell>;
  cost: number;
  /** Null when no segment of the row has time data. */
  workSeconds: number | null;
  waitSeconds: number | null;
};

export type GridRow =
  | { kind: "plan"; key: string; label: string; sums: Sums; rows: GridRow[] }
  | { kind: "milestone"; label: string; sums: Sums; rows: GridRow[] }
  | { kind: "single"; sums: Sums; rows: GridRow[] }
  | { kind: "ticket"; ticket: Ticket; sums: Sums }
  | { kind: "noTicket"; sums: Sums };

export type ProjectGrid = {
  /** The top rows in display order: plans, Single tickets, and No ticket. */
  rows: GridRow[];
  total: Sums;
  /** The largest phase cell of the ticket rows and the No ticket row, by cost and by craft time. */
  largest: { cost: number; workSeconds: number };
};

type PhaseSums = Record<Phase, SegmentSum>;

/** The tickets that Linear found, and the sums of each one that has segments here. */
type Found = {
  known: ReadonlyMap<string, Ticket>;
  perTicket: ReadonlyMap<string, PhaseSums>;
};

const mergePhases = (all: readonly PhaseSums[]): PhaseSums =>
  perPhase((p) => mergeSums(all.map((sums) => sums[p])));

function sums(phases: PhaseSums): Sums {
  const total = mergeSums(PHASES.map((p) => phases[p]));
  return {
    cells: perPhase((p) =>
      phases[p].segments > 0
        ? { cost: phases[p].cost, workSeconds: workSeconds(phases[p]) }
        : null,
    ),
    cost: total.cost,
    workSeconds: workSeconds(total),
    waitSeconds: waitSeconds(total),
  };
}

/** The sums per ticket that Linear knows, and of the segments of no known ticket; null when there are none. */
function ticketSums(
  segments: readonly AttributedSegment[],
  known: ReadonlyMap<string, Ticket>,
) {
  const groups = Map.groupBy(segments, (s) =>
    s.ticket !== null && known.has(s.ticket) ? s.ticket : null,
  );
  const perTicket = new Map<string, PhaseSums>();
  let noTicket: PhaseSums | null = null;
  for (const [key, group] of groups) {
    const phases = phaseSums(group.map((s) => s.segment));
    if (key === null) noTicket = phases;
    else perTicket.set(key, phases);
  }
  return { perTicket, noTicket };
}

/** The plan a ticket belongs to: itself when it is a plan ticket, else its parent when that is one; null for neither. */
function planOf(ticket: Ticket, known: Found["known"]): string | null {
  if (isPlanTitle(ticket.title)) return ticket.key;
  const parent = ticket.parent === null ? undefined : known.get(ticket.parent);
  return parent && isPlanTitle(parent.title) ? parent.key : null;
}

const ticketRow = (
  found: Found,
  key: string,
): GridRow & { kind: "ticket" } => ({
  kind: "ticket",
  ticket: found.known.get(key)!,
  sums: sums(found.perTicket.get(key)!),
});

/** The sums of the ticket rows under these rows. */
const sumsOf = (found: Found, rows: readonly GridRow[]): PhaseSums =>
  mergePhases(
    rows.flatMap((row) =>
      row.kind === "ticket"
        ? [found.perTicket.get(row.ticket.key)!]
        : "rows" in row
          ? [sumsOf(found, row.rows)]
          : [],
    ),
  );

/** The sums of a row over the ticket rows under it. */
const rowSums = (found: Found, rows: readonly GridRow[]) =>
  sums(sumsOf(found, rows));

/** The rows under a plan: its plan ticket, then its tickets, by milestone when they have two or more. */
function planRows(found: Found, planKey: string, keys: readonly string[]) {
  const head = keys.includes(planKey) ? [ticketRow(found, planKey)] : [];
  const members = keys.filter((key) => key !== planKey).sort(byKey);
  const byMilestone = Map.groupBy(
    members,
    (key) => found.known.get(key)!.milestone,
  );
  const milestones = [...byMilestone].filter(
    (entry): entry is [string, string[]] => entry[0] !== null,
  );
  const row = (key: string) => ticketRow(found, key);
  if (milestones.length < 2) return [...head, ...members.map(row)];
  const loose = byMilestone.get(null) ?? [];
  const groups = milestones
    .map(([label, ks]): GridRow & { kind: "milestone" } => {
      const rows = ks.map(row);
      return { kind: "milestone", label, sums: rowSums(found, rows), rows };
    })
    .sort(byCostThenLabel);
  return [...head, ...loose.map(row), ...groups];
}

const byCostThenLabel = (
  a: { sums: Sums; label: string },
  b: { sums: Sums; label: string },
) => b.sums.cost - a.sums.cost || byText(a.label, b.label);

/**
 * The tickets × phases grid of one project, from its attributed segments
 * (`attributedSegments`, filtered to its repository) and every ticket the read
 * found, parents included.
 */
export function projectGrid(
  segments: readonly AttributedSegment[],
  tickets: readonly Ticket[],
): ProjectGrid {
  const known = new Map(tickets.map((t) => [t.key, t]));
  const { perTicket, noTicket } = ticketSums(segments, known);
  const found: Found = { known, perTicket };

  const byPlan = Map.groupBy(perTicket.keys(), (key) =>
    planOf(known.get(key)!, known),
  );
  const singles = byPlan.get(null) ?? [];

  const rows: GridRow[] = [...byPlan]
    .filter((entry): entry is [string, string[]] => entry[0] !== null)
    .map(([key, keys]): GridRow & { kind: "plan" } => {
      const rows = planRows(found, key, keys);
      const label = known.get(key)!.title;
      return { kind: "plan", key, label, sums: rowSums(found, rows), rows };
    })
    .sort(byCostThenLabel);
  if (singles.length > 0) {
    const inner = singles.sort(byKey).map((key) => ticketRow(found, key));
    rows.push({ kind: "single", sums: rowSums(found, inner), rows: inner });
  }
  const shaded = [...perTicket.values(), ...(noTicket ? [noTicket] : [])];
  if (noTicket) rows.push({ kind: "noTicket", sums: sums(noTicket) });

  return {
    rows,
    total: sums(mergePhases(shaded)),
    largest: largestCell(
      shaded.map(sums).flatMap((row) => PHASES.map((p) => row.cells[p])),
    ),
  };
}

/** The kind of a group row, which folds: a plan, a milestone, or Single tickets. */
type GroupKind = "plan" | "milestone" | "single";

/**
 * One rendered row of the grid. A group line has the fold id of its group. A
 * leaf line, a ticket or No ticket, has the kind of the group it is in, or null
 * at the top. `parents` holds the fold ids of the groups above the line.
 */
export type Line = { parents: string[]; depth: number } & (
  | { kind: "group"; row: Extract<GridRow, { kind: GroupKind }>; id: string }
  | {
      kind: "leaf";
      row: Extract<GridRow, { kind: "ticket" | "noTicket" }>;
      parent: GroupKind | null;
    }
);

/** The fold id of a group: unique in its grid. */
function foldId(
  row: Extract<GridRow, { kind: GroupKind }>,
  parent: string | null,
): string {
  if (row.kind === "plan") return `plan:${row.key}`;
  if (row.kind === "milestone") return `${parent}/milestone:${row.label}`;
  return "single";
}

function linesOf(
  rows: readonly GridRow[],
  parent: { kind: GroupKind; id: string } | null,
  parents: string[],
): Line[] {
  const depth = parents.length;
  return rows.flatMap((row): Line[] => {
    if (row.kind === "ticket" || row.kind === "noTicket")
      return [
        { kind: "leaf", row, parent: parent?.kind ?? null, parents, depth },
      ];
    const id = foldId(row, parent?.id ?? null);
    return [
      { kind: "group", row, id, parents, depth },
      ...linesOf(row.rows, { kind: row.kind, id }, [...parents, id]),
    ];
  });
}

/** The rows of the grid in display order, depth first, as lines. */
export function gridLines(grid: ProjectGrid): Line[] {
  return linesOf(grid.rows, null, []);
}
