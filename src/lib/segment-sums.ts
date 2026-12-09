import { PHASES, phaseOf, segmentCost, type Phase } from "./cost";
import type { Segment } from "./session-metadata";

/** A record with the value of each phase. */
export function perPhase<T>(value: (phase: Phase) => T): Record<Phase, T> {
  return Object.fromEntries(
    PHASES.map((phase) => [phase, value(phase)]),
  ) as Record<Phase, T>;
}

/** The sum of some segments: their cost, their craft and wait time, and the models without a price. */
export type SegmentSum = {
  segments: number;
  /** Euros at the price table. */
  cost: number;
  /** The sum of `work_seconds`; a segment without it adds 0. */
  work: number;
  /** The sum of `wait_seconds`; a segment without it adds 0. */
  wait: number;
  /** True when a segment has time data: `work_seconds` or `wait_seconds`. */
  timed: boolean;
  missing: Set<string>;
};

const emptySum = (): SegmentSum => ({
  segments: 0,
  cost: 0,
  work: 0,
  wait: 0,
  timed: false,
  missing: new Set(),
});

function add(sum: SegmentSum, segment: Segment) {
  const cost = segmentCost(segment);
  sum.segments += 1;
  sum.cost += cost.eur;
  sum.work += segment.work_seconds ?? 0;
  sum.wait += segment.wait_seconds ?? 0;
  sum.timed ||=
    segment.work_seconds !== undefined || segment.wait_seconds !== undefined;
  for (const model of cost.missing) sum.missing.add(model);
}

/** The sum of these segments. */
export function sumOf(segments: readonly Segment[]): SegmentSum {
  const sum = emptySum();
  for (const segment of segments) add(sum, segment);
  return sum;
}

/** The sum of these segments in each phase. */
export function phaseSums(
  segments: readonly Segment[],
): Record<Phase, SegmentSum> {
  const sums = perPhase(emptySum);
  for (const segment of segments) add(sums[phaseOf(segment.step)], segment);
  return sums;
}

/** One sum of these sums. */
export function mergeSums(sums: readonly SegmentSum[]): SegmentSum {
  const out = emptySum();
  for (const sum of sums) {
    out.segments += sum.segments;
    out.cost += sum.cost;
    out.work += sum.work;
    out.wait += sum.wait;
    out.timed ||= sum.timed;
    for (const model of sum.missing) out.missing.add(model);
  }
  return out;
}

/** The craft time of a sum, or null when none of its segments has time data. */
export const workSeconds = (sum: SegmentSum) => (sum.timed ? sum.work : null);

/** The wait time of a sum, or null when none of its segments has time data. */
export const waitSeconds = (sum: SegmentSum) => (sum.timed ? sum.wait : null);
