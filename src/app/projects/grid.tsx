"use client";

import { useState } from "react";
import { PHASES } from "@/lib/cost";
import { formatEuro, formatTime } from "@/lib/format";
import {
  gridLines,
  type Cell,
  type GridRow,
  type Line,
  type ProjectGrid,
  type Sums,
} from "@/lib/project-grid";
import type { ShadeBy } from "@/lib/search-params";
import { shadeClass } from "@/lib/shade";
import { PhaseCell } from "../phase-cell";

const label = (row: GridRow) =>
  row.kind === "plan" || row.kind === "milestone"
    ? row.label
    : row.kind === "single"
      ? "Single tickets"
      : "";

/** The phase cells and the totals of a row, each phase cell in its shade class `step`. */
function RowCells({
  sums,
  step,
}: {
  sums: Sums;
  step: (cell: Cell) => string | null;
}) {
  return (
    <>
      {PHASES.map((phase) => (
        <PhaseCell
          key={phase}
          cell={sums.cells[phase]}
          step={step(sums.cells[phase])}
        />
      ))}
      <td className="tot sep">{formatEuro(sums.cost)}</td>
      <td className="tot">{formatTime(sums.workSeconds)}</td>
      <td className="wait">{formatTime(sums.waitSeconds)}</td>
    </>
  );
}

const unshaded = () => null;

/** A ticket row or the No ticket row: the rows with shaded cells. */
function LeafRow({
  line,
  hidden,
  step,
}: {
  line: Line & { kind: "leaf" };
  hidden: boolean;
  step: (cell: Cell) => string | null;
}) {
  const { row } = line;
  if (row.kind === "noTicket")
    return (
      <tr className="group no-ticket">
        <td>No ticket</td>
        <RowCells sums={row.sums} step={step} />
      </tr>
    );
  const t = row.ticket;
  return (
    <tr
      className={line.parent === "milestone" ? "in-milestone" : "in-plan"}
      hidden={hidden}
    >
      <td>
        <span className="key">{t.key}</span>
        {t.title}
        <span className="state">{t.state}</span>
      </td>
      <RowCells sums={row.sums} step={step} />
    </tr>
  );
}

/** A group row with its fold button. */
function GroupRow({
  line,
  hidden,
  open,
  toggle,
}: {
  line: Line & { kind: "group" };
  hidden: boolean;
  open: boolean;
  toggle: () => void;
}) {
  const name = label(line.row);
  return (
    <tr className={line.depth > 0 ? "milestone" : "group"} hidden={hidden}>
      <td>
        <button
          type="button"
          className="fold"
          aria-expanded={open}
          aria-label={`${open ? "Fold" : "Open"} ${name}`}
          onClick={toggle}
        />
        {name}
      </td>
      <RowCells sums={line.row.sums} step={unshaded} />
    </tr>
  );
}

/** The React key of a line: unique in its grid. */
const lineKey = (line: Line) =>
  line.kind === "group"
    ? line.id
    : line.row.kind === "noTicket"
      ? "no-ticket"
      : `${line.parents.join("/")}/${line.row.ticket.key}`;

/**
 * The tickets × phases grid. It holds the fold state: every group is open on
 * load, and a folded group hides its rows, but keeps the fold state of the
 * milestones inside it.
 */
export function Grid({ grid, shade }: { grid: ProjectGrid; shade: ShadeBy }) {
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setFolded((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const step = (cell: Cell) => shadeClass(cell, grid.largest, shade);

  return (
    <table className="grid">
      <thead>
        <tr>
          <th>Ticket</th>
          {PHASES.map((phase) => (
            <th key={phase}>{phase}</th>
          ))}
          <th className="sep">cost</th>
          <th>craft time</th>
          <th>waiting on you</th>
        </tr>
      </thead>
      <tbody>
        {gridLines(grid).map((line) => {
          const hidden = line.parents.some((p) => folded.has(p));
          return line.kind === "leaf" ? (
            <LeafRow
              key={lineKey(line)}
              line={line}
              hidden={hidden}
              step={step}
            />
          ) : (
            <GroupRow
              key={lineKey(line)}
              line={line}
              hidden={hidden}
              open={!folded.has(line.id)}
              toggle={() => toggle(line.id)}
            />
          );
        })}
        <tr className="total">
          <td>Total</td>
          <RowCells sums={grid.total} step={unshaded} />
        </tr>
      </tbody>
    </table>
  );
}
