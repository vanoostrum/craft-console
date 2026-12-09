// The report text: the `Head:` and `Tools:` lines, and the table of the PR and codebase forms.
import { type Change, baseWhere, changedLines, changes } from "./diff-hunks.ts";
import { notMeasured } from "./not-measured.ts";
import {
  git,
  measure,
  METRICS,
  type Metric,
  NO_CRAP,
  run,
  TESTS,
  type Tools,
  trackedFiles,
  type Tree,
  withWorktree,
} from "./tool-runs.ts";

const NEW = "—";

const fileMetrics = (path: string): Metric[] =>
  TESTS.test(path) ? ["file length"] : ["file length", "duplication"];

const functionMetrics = (path: string): Metric[] =>
  NO_CRAP.test(path) ? ["complexity"] : ["complexity", "crap"];

function* prRows(changed: Change[], head: Tree, base: Tree) {
  for (const change of changed) {
    const lines = changedLines(change.hunks);
    const rows: [Metric, string, string | undefined][] = fileMetrics(
      change.path,
    ).map((metric) => [metric, change.path, change.oldPath]);
    for (const fn of head.functions.get(change.path) ?? []) {
      if (![...lines].some((line) => line >= fn.start && line <= fn.end))
        continue;
      const old = baseWhere(fn, change, base);
      for (const metric of functionMetrics(change.path))
        rows.push([metric, fn.where, old]);
    }
    for (const [metric, where, old] of rows) {
      const value = head.values.get(metric)?.get(where);
      const before = old && base.values.get(metric)?.get(old);
      if (value !== undefined)
        yield `| ${metric} | ${where} | ${before ?? NEW} | ${value} |`;
    }
  }
}

function* codebaseRows(files: string[], head: Tree) {
  for (const path of files) {
    const rows = fileMetrics(path).map((metric) => [metric, path] as const);
    for (const fn of head.functions.get(path) ?? [])
      rows.push(
        ...functionMetrics(path).map((metric) => [metric, fn.where] as const),
      );
    for (const [metric, where] of rows) {
      const value = head.values.get(metric)?.get(where);
      if (value !== undefined) yield `| ${metric} | ${where} | ${value} |`;
    }
  }
}

const PR_HEADER = ["| Metric | Where | Base | Head |", "|---|---|---|---|"];

export const prReport = (root: string, ref: string, found: Tools) => {
  const mergeBase = run("git", ["merge-base", ref, "HEAD"], root);
  if (mergeBase.status !== 0)
    return [
      ...PR_HEADER,
      ...METRICS.map(
        (metric) => `Not measured: ${metric} — no merge base with ${ref}`,
      ),
    ];
  const commit = mergeBase.stdout.trim();
  const changed = changes(root, commit);
  const head = measure(
    root,
    changed.map(({ path }) => path),
    found,
  );
  const old = changed.flatMap(({ oldPath }) => (oldPath ? [oldPath] : []));
  const base = withWorktree(root, commit, (path) => measure(path, old, found));
  const gaps = notMeasured(found, { base, head });
  return [...PR_HEADER, ...prRows(changed, head, base), ...gaps];
};

export const codebaseReport = (root: string, found: Tools) => {
  const files = trackedFiles(root);
  const head = measure(root, files, found);
  const gaps = notMeasured(found, { head });
  return [
    "| Metric | Where | Value |",
    "|---|---|---|",
    ...codebaseRows(files, head),
    ...gaps,
  ];
};

export const headLine = (root: string) => {
  const sha = git(root, "rev-parse", "HEAD").trim();
  const dirty = git(
    root,
    "status",
    "--porcelain",
    "--untracked-files=no",
  ).trim();
  return `Head: ${sha}${dirty ? "-dirty" : ""}`;
};

export const toolsLine = (found: Tools) => {
  const parts: string[] = [];
  if (found.eslint) parts.push(`complexity: ESLint ${found.eslint}`);
  if (found.eslint && found.vitest && found.coverage)
    parts.push(
      `crap: ESLint ${found.eslint} and Vitest ${found.vitest} with @vitest/coverage-v8 ${found.coverage}`,
    );
  if (found.jscpd) parts.push(`duplication: jscpd ${found.jscpd}`);
  parts.push("file length: line count");
  return `Tools: ${parts.join(", ")}`;
};
