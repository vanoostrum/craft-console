import { describe, expect, it } from "vitest";
import {
  allMissingModels,
  missingCostNote,
  phaseOf,
  segmentCost,
} from "./cost";
import type { Segment } from "./session-metadata";

const usage = (input: number, output: number, write: number, read: number) => ({
  input_tokens: input,
  output_tokens: output,
  cache_creation_input_tokens: write,
  cache_read_input_tokens: read,
});

const segment = (
  tokens: Segment["tokens"],
  subagents: Segment["tokens"][] = [],
): Segment => ({
  step: "build",
  ticket: "X-1",
  started_at: null,
  ended_at: null,
  tokens,
  subagents: subagents.map((t, i) => ({
    agent_id: `a${i}`,
    role: null,
    started_at: null,
    ended_at: null,
    tokens: t,
  })),
});

describe("segmentCost", () => {
  it("prices each token kind of one model in euros", () => {
    // Opus 5.5: $4 in, $20 out, $5 cache write, $0.20 cache read per million; €0.93 per $.
    const cost = segmentCost(
      segment({ "claude-opus-5-5": usage(1e6, 1e6, 1e6, 1e6) }),
    );
    expect(cost.eur).toBeCloseTo(29.2 * 0.93, 10);
    expect(cost.missing).toEqual([]);
  });

  it("adds several models", () => {
    const cost = segmentCost(
      segment({
        "claude-sonnet-5-5": usage(1e6, 0, 0, 0),
        "claude-haiku-5-5": usage(0, 2e6, 0, 0),
      }),
    );
    expect(cost.eur).toBeCloseTo((2 + 1) * 0.93, 10);
  });

  it("adds the tokens of every subagent", () => {
    const cost = segmentCost(
      segment({ "claude-opus-5-5": usage(0, 0, 0, 1e6) }, [
        { "claude-sonnet-5-5": usage(0, 0, 1e6, 0) },
        { "claude-haiku-5-5": usage(1e6, 0, 0, 0) },
      ]),
    );
    expect(cost.eur).toBeCloseTo((0.2 + 2.5 + 0.1) * 0.93, 10);
  });

  it("leaves out a model that is not in the price table, and names it", () => {
    const cost = segmentCost(
      segment({
        "claude-opus-5-5": usage(1e6, 0, 0, 0),
        "claude-opus-6": usage(1, 0, 0, 0),
      }),
    );
    expect(cost.eur).toBeCloseTo(4 * 0.93, 10);
    expect(cost.missing).toEqual(["claude-opus-6"]);
  });

  it("does not name an unknown model with only zero counts", () => {
    const cost = segmentCost(
      segment({ "<synthetic>": usage(0, 0, 0, 0) }, [
        { "<synthetic>": usage(0, 0, 0, 0) },
      ]),
    );
    expect(cost).toEqual({ eur: 0, missing: [] });
  });

  it("names an unknown model that only a subagent used, once", () => {
    const cost = segmentCost(
      segment({ "claude-opus-5-5": usage(0, 0, 0, 0) }, [
        { "claude-opus-6": usage(0, 0, 0, 5) },
        { "claude-opus-6": usage(0, 3, 0, 0) },
      ]),
    );
    expect(cost).toEqual({ eur: 0, missing: ["claude-opus-6"] });
  });

  it("prices by the token keys, not the model field", () => {
    const cost = segmentCost({
      ...segment({ "claude-haiku-5-5": usage(1e6, 0, 0, 0) }),
      model: "claude-opus-5-5",
    });
    expect(cost.eur).toBeCloseTo(0.1 * 0.93, 10);
  });
});

describe("phaseOf", () => {
  it.each([
    ["plan", "plan"],
    ["spec", "spec"],
    ["design", "design"],
    ["build", "build"],
    ["review", "review"],
    ["merge", "merge"],
    ["brainstorm", "other"],
    ["setup", "other"],
    ["next", "other"],
    ["deploy", "other"],
    ["craft:build", "other"],
    ["constructor", "other"],
    [null, "other"],
  ] as const)("gives %j the phase %s", (step, phase) => {
    expect(phaseOf(step)).toBe(phase);
  });
});

describe("allMissingModels", () => {
  it("gives each missing model of the rows once, sorted", () => {
    expect(
      allMissingModels([
        { missingModels: ["m-b", "m-c"] },
        { missingModels: [] },
        { missingModels: ["m-a", "m-b"] },
      ]),
    ).toEqual(["m-a", "m-b", "m-c"]);
  });

  it("gives no models for no rows", () => {
    expect(allMissingModels([])).toEqual([]);
  });
});

describe("missingCostNote", () => {
  it("names one model in the singular", () => {
    expect(missingCostNote(["m-a"])).toBe(
      "* Some cost is missing: m-a is not in the price table. Its tokens are left out of the cost.",
    );
  });

  it("names two or more models in the plural, as given", () => {
    expect(missingCostNote(["m-a", "m-b"])).toBe(
      "* Some cost is missing: m-a, m-b are not in the price table. Their tokens are left out of the cost.",
    );
  });

  it("gives no note when no model is missing", () => {
    expect(missingCostNote([])).toBeNull();
  });
});
