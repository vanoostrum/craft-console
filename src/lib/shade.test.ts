import { describe, expect, it } from "vitest";
import { shadeClass, shadeStep } from "./shade";

describe("shadeStep", () => {
  it.each([
    [null, 10, null],
    [0, 10, null],
    [5, 0, null],
    [10, 10, 5],
    [0.01, 10, 1],
    [2, 10, 1],
    [2.01, 10, 2],
    [4, 10, 2],
    [6, 10, 3],
    [8, 10, 4],
    [8.01, 10, 5],
  ] as const)("gives %j of %j the step %j", (value, largest, step) => {
    expect(shadeStep(value, largest)).toBe(step);
  });
});

describe("shadeClass", () => {
  const LARGEST = { cost: 10, workSeconds: 100 };
  /** A cell at the top step by cost and at the lowest step by craft time. */
  const CELL = { cost: 10, workSeconds: 1 };

  it("shades a cell by the value that the page shades by", () => {
    expect(shadeClass(CELL, LARGEST, "cost")).toBe("c5");
    expect(shadeClass(CELL, LARGEST, "time")).toBe("c1");
  });

  it("gives no class to an empty cell", () => {
    expect(shadeClass(null, LARGEST, "cost")).toBeNull();
  });

  it("gives no class to a cell without time data, by craft time", () => {
    expect(
      shadeClass({ cost: 10, workSeconds: null }, LARGEST, "time"),
    ).toBeNull();
  });

  it("gives no class when the largest is 0", () => {
    expect(shadeClass(CELL, { cost: 0, workSeconds: 0 }, "cost")).toBeNull();
  });
});
