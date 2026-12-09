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

/** The shade step 1 to 5 of a cell value, relative to the largest; null for no value, 0, or no largest. */
export function shadeStep(
  value: number | null,
  largest: number,
): 1 | 2 | 3 | 4 | 5 | null {
  if (value === null || !(value > 0) || !(largest > 0)) return null;
  return Math.min(5, Math.max(1, Math.ceil((5 * value) / largest))) as
    1 | 2 | 3 | 4 | 5;
}

/** The sums per ticket that Linear knows, and of the segments of no known ticket; null when there are none. */
function ticketSums(
  segments: readonly AttributedSegment[],
  known: ReadonlyMap<string, Ticket>,
) {
  const groups = new Map<string | null, AttributedSegment[]>();
  for (const s of segments) {
    const key = s.ticket !== null && known.has(s.ticket) ? s.ticket : null;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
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
  const milestones = new Map<string, string[]>();
  const loose: string[] = [];
  for (const key of members) {
    const m = found.known.get(key)!.milestone;
    if (m === null) loose.push(key);
    else milestones.set(m, [...(milestones.get(m) ?? []), key]);
  }
  const row = (key: string) => ticketRow(found, key);
  if (milestones.size < 2) return [...head, ...members.map(row)];
  const groups = [...milestones]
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

  const plans = new Map<string, string[]>();
  const singles: string[] = [];
  for (const key of perTicket.keys()) {
    const plan = planOf(known.get(key)!, known);
    if (plan === null) singles.push(key);
    else plans.set(plan, [...(plans.get(plan) ?? []), key]);
  }

  const rows: GridRow[] = [...plans]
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
