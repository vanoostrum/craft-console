import { describe, expect, it } from "vitest";
import { attributedSegments, type AttributedSegment } from "./attribution";
import {
  gridLines,
  projectGrid,
  type GridRow,
  type Line,
} from "./project-grid";
import type { Segment } from "./session-metadata";
import { segment, session, ticket } from "./test-builders";

const attributed = (segments: Segment[]): AttributedSegment[] =>
  attributedSegments([session("o/r", segments)], []);

/** The rows as `<kind> <label or key>`, depth first, indented by level. */
function outline(rows: readonly GridRow[], depth = 0): string[] {
  return rows.flatMap((row) => {
    const pad = "  ".repeat(depth);
    switch (row.kind) {
      case "ticket":
        return [`${pad}${row.ticket.key}`];
      case "noTicket":
        return [`${pad}No ticket`];
      case "single":
        return [`${pad}Single tickets`, ...outline(row.rows, depth + 1)];
      default:
        return [`${pad}${row.label}`, ...outline(row.rows, depth + 1)];
    }
  });
}

describe("projectGrid", () => {
  it("heads a group with a plan ticket that has a parent of its own", () => {
    const tickets = [
      ticket("A-1", { title: "Plan: Outer" }),
      ticket("A-2", { title: "Plan: Inner", parent: "A-1" }),
      ticket("A-3", { parent: "A-2" }),
    ];
    const grid = projectGrid(
      attributed([segment("A-2", 1000), segment("A-3", 1000)]),
      tickets,
    );
    expect(outline(grid.rows)).toEqual(["Plan: Inner", "  A-2", "  A-3"]);
  });

  it("puts a ticket whose parent Linear does not find under Single tickets", () => {
    const grid = projectGrid(attributed([segment("A-3", 1000)]), [
      ticket("A-3", { parent: "A-99" }),
    ]);
    expect(outline(grid.rows)).toEqual(["Single tickets", "  A-3"]);
  });

  it("puts a key that Linear does not know under No ticket", () => {
    const grid = projectGrid(
      attributed([segment("A-404", 1000), segment(null, 1000)]),
      [],
    );
    expect(outline(grid.rows)).toEqual(["No ticket"]);
    expect(grid.rows[0].sums.cost).toBeCloseTo(2 * 0.02 * 0.93, 10);
  });

  it("shows a plan with no plan ticket row when no segment names the plan ticket", () => {
    const grid = projectGrid(attributed([segment("A-2", 1000)]), [
      ticket("A-1", { title: "Plan: P" }),
      ticket("A-2", { parent: "A-1" }),
    ]);
    expect(outline(grid.rows)).toEqual(["Plan: P", "  A-2"]);
  });

  it("shows no milestone rows when the plan's tickets have one milestone and no milestone", () => {
    const grid = projectGrid(
      attributed([segment("A-3", 1000), segment("A-2", 1000)]),
      [
        ticket("A-1", { title: "Plan: P" }),
        ticket("A-2", { parent: "A-1", milestone: "P: One" }),
        ticket("A-3", { parent: "A-1" }),
      ],
    );
    expect(outline(grid.rows)).toEqual(["Plan: P", "  A-2", "  A-3"]);
  });

  it("puts tickets with no milestone before the milestones, and sorts milestones and plans by cost, then label", () => {
    const grid = projectGrid(
      attributed([
        segment("A-1", 1000),
        segment("A-4", 1000),
        segment("A-3", 1000),
        segment("A-5", 1000),
        segment("A-2", 1000),
        segment("B-1", 2000),
        segment("C-1", 2000),
      ]),
      [
        ticket("A-1", { title: "Plan: A" }),
        ticket("A-2", { parent: "A-1", milestone: "A: Zeta" }),
        ticket("A-3", { parent: "A-1", milestone: "A: Alpha" }),
        ticket("A-4", { parent: "A-1" }),
        ticket("A-5", { parent: "A-1" }),
        ticket("B-1", { title: "Plan: C" }),
        ticket("C-1", { title: "Plan: B" }),
      ],
    );
    expect(outline(grid.rows)).toEqual([
      "Plan: A",
      "  A-1",
      "  A-4",
      "  A-5",
      "  A: Alpha",
      "    A-3",
      "  A: Zeta",
      "    A-2",
      "Plan: B",
      "  C-1",
      "Plan: C",
      "  B-1",
    ]);
  });

  it("gives null time to a cell and a row with no time data, and time to a cell that has it", () => {
    const grid = projectGrid(
      attributed([
        segment("A-1", 1000),
        segment("A-1", 1000, {
          step: "spec",
          work_seconds: 60,
          wait_seconds: 5,
        }),
      ]),
      [ticket("A-1")],
    );
    const row = (grid.rows[0] as GridRow & { kind: "single" }).rows[0];
    expect(row.sums.cells.build).toEqual({
      cost: expect.any(Number),
      workSeconds: null,
    });
    expect(row.sums.cells.spec?.workSeconds).toBe(60);
    expect(row.sums.cells.plan).toBeNull();
    expect(row.sums.workSeconds).toBe(60);
    expect(row.sums.waitSeconds).toBe(5);
    expect(grid.largest.workSeconds).toBe(60);

    const untimed = projectGrid(attributed([segment("A-1", 1000)]), [
      ticket("A-1"),
    ]);
    expect(untimed.total.workSeconds).toBeNull();
    expect(untimed.total.waitSeconds).toBeNull();
    expect(untimed.largest.workSeconds).toBe(0);
  });
});

describe("gridLines", () => {
  /** A line as `<depth> <group id>` for a group, or `<depth> <key> in <parent kind>` for a leaf. */
  const show = (line: Line) =>
    line.kind === "group"
      ? `${line.depth} ${line.id}`
      : `${line.depth} ${line.row.kind === "ticket" ? line.row.ticket.key : "No ticket"} in ${line.parent}`;

  it("gives each group its fold id, and each ticket the kind of its parent, with the fold ids above it", () => {
    const grid = projectGrid(
      attributed([
        segment("A-1", 1000),
        segment("A-2", 1000),
        segment("A-3", 1000),
        segment("S-1", 1000),
        segment(null, 1000),
      ]),
      [
        ticket("A-1", { title: "Plan: A" }),
        ticket("A-2", { parent: "A-1", milestone: "A: One" }),
        ticket("A-3", { parent: "A-1", milestone: "A: Two" }),
        ticket("S-1"),
      ],
    );
    const lines = gridLines(grid);
    expect(lines.map(show)).toEqual([
      "0 plan:A-1",
      "1 A-1 in plan",
      "1 plan:A-1/milestone:A: One",
      "2 A-2 in milestone",
      "1 plan:A-1/milestone:A: Two",
      "2 A-3 in milestone",
      "0 single",
      "1 S-1 in single",
      "0 No ticket in null",
    ]);
    expect(lines[3].parents).toEqual(["plan:A-1", "plan:A-1/milestone:A: One"]);
  });
});
