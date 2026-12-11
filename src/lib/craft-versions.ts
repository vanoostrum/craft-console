import { attributedSegments, type AttributedSegment } from "./attribution";
import { change, type Change } from "./change";
import { allMissingModels, PHASES, phaseOf, type Phase } from "./cost";
import type { Ticket } from "./readers";
import { perPhase, sumOf, type SegmentSum } from "./segment-sums";
import type { SessionMetadata } from "./session-metadata";
import { largestCell } from "./shade";

type Parts = [number, number, number];

/** "2.9.0" as [2, 9, 0]; null for an unknown version. */
export function parseCraftVersion(
  value: string | null | undefined,
): Parts | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value ?? "");
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** One phase on one version. Null in `cells`: no ticket had the phase on that version. */
export type VersionCell = {
  cost: number;
  workSeconds: number | null;
  missingModels: string[];
};

export type VersionRow = {
  /** The version as `craft_version` gives it; null for the Unknown version row. */
  version: string | null;
  tickets: number;
  cells: Record<Phase, VersionCell | null>;
  /** The sum of the cell costs. */
  cost: number;
  /** The sum of the cell times; null when no ticket on this version has time data. */
  workSeconds: number | null;
  /** The models without a price in this row, sorted. */
  missingModels: string[];
  costChange: Change;
  timeChange: Change;
};

export type CraftVersions = {
  /** Known versions newest first, then the Unknown version row if it has data. */
  rows: VersionRow[];
  /** The largest cell of the known rows; 0 when there is none. */
  largest: { cost: number; workSeconds: number };
};

/** A segment that counts toward a ticket that Linear knows. */
type Counted = AttributedSegment & { ticket: string };

/** The average per ticket of one phase on one version. */
function cell(segments: readonly Counted[] | undefined): VersionCell | null {
  if (!segments) return null;
  const all: SegmentSum[] = [
    ...Map.groupBy(segments, (s) => s.ticket).values(),
  ].map((group) => sumOf(group.map((s) => s.segment)));
  const timed = all.filter((w) => w.timed);
  return {
    cost: all.reduce((sum, w) => sum + w.cost, 0) / all.length,
    workSeconds:
      timed.length > 0
        ? timed.reduce((sum, w) => sum + w.work, 0) / timed.length
        : null,
    missingModels: [...new Set(all.flatMap((w) => [...w.missing]))].sort(),
  };
}

/** The segments of tickets that Linear knows, after the brief move, by version (null: unknown). */
function workOf(
  sessions: readonly SessionMetadata[],
  tickets: readonly Ticket[],
): Map<string | null, Counted[]> {
  const known = new Set(tickets.map((t) => t.key));
  const counted = attributedSegments(sessions, tickets).filter(
    (s): s is Counted => s.ticket !== null && known.has(s.ticket),
  );
  return Map.groupBy(
    counted,
    ({ segment }) =>
      parseCraftVersion(segment.craft_version)?.join(".") ?? null,
  );
}

/** The row of one version, with no change lines yet. */
function versionRow(
  version: string | null,
  segments: readonly Counted[],
): VersionRow {
  const phases = Map.groupBy(segments, (s) => phaseOf(s.segment.step));
  const cells = perPhase((p) => cell(phases.get(p)));
  const values = PHASES.flatMap((p) => (cells[p] ? [cells[p]] : []));
  const times = values.flatMap((c) =>
    c.workSeconds === null ? [] : [c.workSeconds],
  );
  return {
    version,
    tickets: new Set(segments.map((s) => s.ticket)).size,
    cells,
    cost: values.reduce((sum, c) => sum + c.cost, 0),
    workSeconds: times.length > 0 ? times.reduce((a, b) => a + b, 0) : null,
    missingModels: allMissingModels(values),
    costChange: null,
    timeChange: null,
  };
}

/** Set the change lines of the known rows, newest first, each against the older rows. */
function setChanges(knownRows: readonly VersionRow[]) {
  for (const [i, r] of knownRows.entries()) {
    const older = knownRows.slice(i + 1);
    const of = (value: (o: VersionRow) => number | null) =>
      older.map((o) => ({ value: value(o), version: o.version! }));
    r.costChange = change(
      r.cost,
      of((o) => o.cost),
    );
    r.timeChange = change(
      r.workSeconds,
      of((o) => o.workSeconds),
    );
  }
}

/** The craft version order, oldest first, for `sort`: below 0 when `a` is older than `b`. */
export function compareCraftVersions(a: string, b: string): number {
  const [x, y] = [parseCraftVersion(a)!, parseCraftVersion(b)!];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

const newestFirst = (a: string, b: string) => compareCraftVersions(b, a);

/**
 * The Craft versions page: per craft version, the average cost and craft time
 * per phase per ticket, over every project. Only segments of a ticket that
 * Linear knows count, after the brief move of `attributedSegments`.
 */
export function craftVersions(
  sessions: readonly SessionMetadata[],
  tickets: readonly Ticket[],
): CraftVersions {
  const work = workOf(sessions, tickets);
  const knownRows = [...work.keys()]
    .filter((v): v is string => v !== null)
    .sort(newestFirst)
    .map((version) => versionRow(version, work.get(version)!));
  setChanges(knownRows);
  const unknown = work.get(null);
  return {
    rows: unknown ? [...knownRows, versionRow(null, unknown)] : knownRows,
    largest: largestCell(
      knownRows.flatMap((r) => PHASES.map((p) => r.cells[p])),
    ),
  };
}
