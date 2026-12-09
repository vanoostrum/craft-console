import { describe, expect, it } from "vitest";
import { byKey, byText, mostCommon } from "./order";
import { repoSlug } from "./session-metadata";

const self = (value: string) => value;

describe("byText", () => {
  it("orders by code unit, so capitals come before small letters", () => {
    expect(["b", "a", "B", "a"].sort(byText)).toEqual(["B", "a", "a", "b"]);
  });
});

describe("byKey", () => {
  it("sorts keys by team, then by number", () => {
    expect(["NAP-100", "CRAFT-2", "NAP-99", "x", "NAP-7"].sort(byKey)).toEqual([
      "CRAFT-2",
      "NAP-7",
      "NAP-99",
      "NAP-100",
      "x",
    ]);
  });
});

describe("mostCommon", () => {
  it("gives the value that occurs most often", () => {
    expect(mostCommon(["b", "a", "b", "c", "b", "a"], self)).toBe("b");
  });

  it("gives the first by name on a tie", () => {
    expect(mostCommon(["c", "b", "c", "b"], self)).toBe("b");
  });

  it("gives undefined for no values", () => {
    expect(mostCommon([], self)).toBeUndefined();
  });

  it("lets null win the count", () => {
    expect(mostCommon([null, "o/a", null], repoSlug)).toBeNull();
  });

  it("breaks a tie with null by the name that the caller gives it", () => {
    expect(mostCommon([null, "p/q"], repoSlug)).toBeNull();
    expect(mostCommon([null, "a/b"], repoSlug)).toBe("a/b");
  });
});
