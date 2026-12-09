import { describe, expect, it } from "vitest";
import { EUR_PER_USD, PRICES } from "./prices";
import {
  NO_REPOSITORY,
  perTicket,
  projectDetail,
  projects,
  type Project,
} from "./projects";
import { segment, session, ticket } from "./test-builders";

const NOW = new Date("2026-11-22T12:00:00Z");
/** The euros of one output token of claude-opus-5-5. */
const EUR_PER_TOKEN = (PRICES["claude-opus-5-5"].output / 1e6) * EUR_PER_USD;

const rowsOf = (...args: Parameters<typeof projects>) =>
  projects(...args).map((row) => `${row.name} ${row.repository}`);

describe("projects", () => {
  it("orders by cost, then name, then repository, with No repository last", () => {
    const rows = rowsOf(
      [
        session(null, [segment(null, 9000)]),
        session("o/z", [segment("Z-1", 1000)], { tickets: ["Z-1"] }),
        session("o/y", [segment("Y-1", 1000)], { tickets: ["Y-1"] }),
        session("o/b", [segment(null, 1000)]),
        session("o/a", [segment(null, 1000)]),
        session("o/big", [segment(null, 2000)]),
      ],
      [ticket("Z-1", { project: "Same" }), ticket("Y-1", { project: "Same" })],
      NOW,
    );
    expect(rows).toEqual([
      "o/big o/big",
      "Same o/y",
      "Same o/z",
      "o/a o/a",
      "o/b o/b",
      `${NO_REPOSITORY} null`,
    ]);
  });

  it("names a project after the Linear project of most of its tickets, the first by name on a tie, with that project's URL", () => {
    const [row] = projects(
      [
        session(
          "o/r",
          [segment("A-1", 1), segment("A-2", 1), segment("A-3", 1)],
          { tickets: ["A-1", "A-2", "A-3"] },
        ),
      ],
      [
        ticket("A-1", { project: "Zed", projectUrl: "https://l/zed" }),
        ticket("A-2", { project: "Alpha", projectUrl: "https://l/alpha" }),
        ticket("A-3", { project: null }),
      ],
      NOW,
    );
    expect(row).toMatchObject({
      name: "Alpha",
      linearUrl: "https://l/alpha",
      tickets: 3,
    });
  });

  it("counts only ticket keys that Linear knows, and names the project after its repository without them", () => {
    const [row] = projects(
      [session("o/r", [segment("A-404", 1)], { tickets: ["A-404"] })],
      [],
      NOW,
    );
    expect(row).toMatchObject({
      name: "o/r",
      repository: "o/r",
      linearUrl: null,
      tickets: 0,
      sessions: 1,
    });
  });

  it("gives no time to a repository with no time data", () => {
    const [row] = projects([session("o/r", [segment(null, 1)])], [], NOW);
    expect(row.workSeconds).toBeNull();
    expect(row.waitSeconds).toBeNull();
    expect(row.phaseWork.build).toBe(0);
  });

  it("counts a segment with wait time and no work time as timed, with 0 craft time", () => {
    const [row] = projects(
      [session("o/r", [segment(null, 1, { wait_seconds: 30 })])],
      [],
      NOW,
    );
    expect(row.workSeconds).toBe(0);
    expect(row.waitSeconds).toBe(30);
  });

  it("sums cost and craft time per phase", () => {
    const [row] = projects(
      [
        session("o/r", [
          segment(null, 1000, { work_seconds: 60 }),
          segment(null, 2000, { step: "spec", work_seconds: 30 }),
        ]),
      ],
      [],
      NOW,
    );
    expect(row.cost).toBeCloseTo(3000 * EUR_PER_TOKEN, 10);
    expect(row.phaseCost.build).toBeCloseTo(1000 * EUR_PER_TOKEN, 10);
    expect(row.phaseCost.spec).toBeCloseTo(2000 * EUR_PER_TOKEN, 10);
    expect(row.phaseWork).toMatchObject({ build: 60, spec: 30, plan: 0 });
    expect(row.workSeconds).toBe(90);
  });

  it("lists the models that the price table cannot price, sorted, each once", () => {
    const unpriced = (model: string) =>
      segment(null, 0, {
        tokens: {
          [model]: {
            input_tokens: 1,
            output_tokens: 0,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 0,
          },
        },
      });
    const [row] = projects(
      [
        session("o/r", [
          unpriced("z-model"),
          unpriced("a-model"),
          unpriced("z-model"),
        ]),
      ],
      [],
      NOW,
    );
    expect(row.missingModels).toEqual(["a-model", "z-model"]);
  });

  it("counts the month cost only for segments in the month of now, in Europe/Amsterdam", () => {
    const [row] = projects(
      [
        session("o/r", [
          // 2026-11-01 00:30 in Amsterdam: November.
          segment(null, 1000, { ended_at: "2026-10-31T23:30:00Z" }),
          // 2026-10-31 23:30 in Amsterdam: October.
          segment(null, 2000, { ended_at: "2026-10-31T22:30:00Z" }),
        ]),
      ],
      [],
      NOW,
    );
    expect(row.monthCost).toBeCloseTo(1000 * EUR_PER_TOKEN, 10);
    expect(row.cost).toBeCloseTo(3000 * EUR_PER_TOKEN, 10);
  });
});

describe("perTicket", () => {
  const project = (over: Partial<Project>): Project => {
    const [row] = projects([session("o/r", [segment(null, 1000)])], [], NOW);
    return { ...row, ...over };
  };

  it("divides the cost and the craft time by the tickets", () => {
    expect(
      perTicket(project({ tickets: 4, cost: 10, workSeconds: 600 })),
    ).toEqual({ cost: 2.5, workSeconds: 150 });
  });

  it("gives no cost and no time a ticket for 0 tickets", () => {
    expect(
      perTicket(project({ tickets: 0, cost: 10, workSeconds: 600 })),
    ).toEqual({ cost: null, workSeconds: null });
  });

  it("gives no time a ticket without time data", () => {
    expect(
      perTicket(project({ tickets: 2, cost: 10, workSeconds: null })),
    ).toEqual({ cost: 5, workSeconds: null });
  });
});

describe("projectDetail", () => {
  const SETTINGS = { now: NOW, maxPlanEur: 100 };
  const READ = {
    sessions: [
      session(
        "o/a",
        [segment("A-1", 3000, { ended_at: "2026-11-10T00:00:00Z" })],
        {
          tickets: ["A-1"],
        },
      ),
      session("o/b", [
        segment(null, 1000, { ended_at: "2026-11-10T00:00:00Z" }),
      ]),
      session(null, [segment(null, 1000)]),
    ],
    tickets: [ticket("A-1")],
  };

  it("gives the project of a repository, its Max share, and its grid of only its segments", () => {
    const detail = projectDetail(READ, "o/a", SETTINGS);
    expect(detail?.project.repository).toBe("o/a");
    // o/a has 3 of the 5 parts of the cost in November, of a €100 plan.
    expect(detail?.share).toBeCloseTo(60, 10);
    expect(detail?.grid.rows.map((row) => row.kind)).toEqual(["single"]);
  });

  it("finds the No repository project with the repository null", () => {
    const detail = projectDetail(READ, null, SETTINGS);
    expect(detail?.project.name).toBe(NO_REPOSITORY);
    expect(detail?.grid.rows.map((row) => row.kind)).toEqual(["noTicket"]);
  });

  it("gives null for a repository with no sessions", () => {
    expect(projectDetail(READ, "o/none", SETTINGS)).toBeNull();
  });
});
