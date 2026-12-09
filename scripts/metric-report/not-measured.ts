// The `Not measured` handling: the metrics that a missing tool or a failed run leaves out.
import { METRICS, type Metric, type Tools, type Tree } from "./tool-runs.ts";

const toolGaps = (found: Tools) => {
  const gaps = new Map<Metric, string>();
  if (!found.eslint)
    gaps
      .set("complexity", "eslint not installed")
      .set("crap", "eslint not installed");
  else if (!found.vitest) gaps.set("crap", "vitest not installed");
  else if (!found.coverage)
    gaps.set("crap", "@vitest/coverage-v8 not installed");
  if (!found.jscpd) gaps.set("duplication", "jscpd not installed");
  return gaps;
};

// The reasons each tree could not measure `metric`, as `<reason> at <tree> and <tree>`.
const runGaps = (metric: Metric, trees: Record<string, Tree>) => {
  const failed = new Map<string, string[]>();
  for (const [name, tree] of Object.entries(trees)) {
    const reason = tree.gaps.get(metric);
    if (reason) failed.set(reason, [...(failed.get(reason) ?? []), name]);
  }
  return [...failed].map(([why, at]) => `${why} at ${at.join(" and ")}`);
};

const dropMetric = (metric: Metric, trees: Record<string, Tree>) => {
  for (const tree of Object.values(trees)) tree.values.delete(metric);
};

// One `Not measured:` line per metric that a missing tool or a failed run leaves out. A metric that
// one tree could not measure is dropped from every tree, so no row compares a value with nothing.
export const notMeasured = (found: Tools, trees: Record<string, Tree>) => {
  const lines: string[] = [];
  const gaps = toolGaps(found);
  for (const metric of METRICS) {
    const reasons = runGaps(metric, trees);
    if (reasons.length) dropMetric(metric, trees);
    const reason = gaps.get(metric) ?? reasons.join("; ");
    if (reason) lines.push(`Not measured: ${metric} — ${reason}`);
  }
  return lines;
};
