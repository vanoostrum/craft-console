import { describe, expect, it } from "vitest";
import { PHASES, type Phase } from "./cost";
import { phaseMix } from "./phase-mix";

const values = (some: Partial<Record<Phase, number>>) =>
  Object.fromEntries(PHASES.map((p) => [p, some[p] ?? 0])) as Record<
    Phase,
    number
  >;

describe("phaseMix", () => {
  const row = {
    phaseCost: values({ build: 3, review: 1 }),
    phaseWork: values({ spec: 1 }),
  };

  it("gives the share of each phase with a value, in phase order, by cost", () => {
    expect(phaseMix(row, "cost")).toEqual({
      title: "build 75%, review 25%",
      parts: [
        { phase: "build", share: 75 },
        { phase: "review", share: 25 },
      ],
    });
  });

  it("gives the shares by craft time when the page shades by craft time", () => {
    expect(phaseMix(row, "time").title).toBe("spec 100%");
  });

  it("rounds each share in the title", () => {
    const thirds = {
      phaseCost: values({ plan: 1, spec: 2 }),
      phaseWork: values({}),
    };
    expect(phaseMix(thirds, "cost").title).toBe("plan 33%, spec 67%");
  });

  it.each([
    ["cost", "no cost"],
    ["time", "no craft time"],
  ] as const)(
    "names a total of 0 by %s as %j, with no parts",
    (shade, title) => {
      const empty = { phaseCost: values({}), phaseWork: values({}) };
      expect(phaseMix(empty, shade)).toEqual({ title, parts: [] });
    },
  );
});
