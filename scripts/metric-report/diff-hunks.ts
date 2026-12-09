// The git diff and hunk mapping: the changed files, and the base line and `Where` of a head function.
import type { Fn } from "./function-heads.ts";
import { git, measured, type Tree } from "./tool-runs.ts";

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

type Hunk = {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
};
export type Change = { path: string; oldPath?: string; hunks: Hunk[] };

const parseHunks = (diff: string) => {
  const hunks = new Map<string, Hunk[]>();
  let current: Hunk[] = [];
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) {
      current = [];
      if (line.startsWith("+++ b/")) hunks.set(line.slice(6), current);
    }
    const match = line.match(HUNK);
    if (match)
      current.push({
        oldStart: Number(match[1]),
        oldCount: Number(match[2] ?? "1"),
        newStart: Number(match[3]),
        newCount: Number(match[4] ?? "1"),
      });
  }
  return hunks;
};

// The `*.ts` and `*.tsx` files that the working tree adds or changes since `base`.
export const changes = (root: string, base: string): Change[] => {
  const status = git(
    root,
    "diff",
    "--find-renames",
    "--name-status",
    "-z",
    base,
  ).split("\0");
  const paths = new Map<string, string | undefined>();
  for (let i = 0; i < status.length - 1;) {
    const kind = status[i][0];
    const old = status[i + 1];
    const path = "RC".includes(kind) ? status[i + 2] : old;
    i += "RC".includes(kind) ? 3 : 2;
    if (kind !== "D" && measured(path))
      paths.set(path, kind === "A" ? undefined : old);
  }
  const hunks = parseHunks(
    git(
      root,
      "diff",
      "--find-renames",
      "-U0",
      "--no-color",
      "--src-prefix=a/",
      "--dst-prefix=b/",
      base,
    ),
  );
  return [...paths]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, oldPath]) => ({
      path,
      oldPath,
      hunks: hunks.get(path) ?? [],
    }));
};

// The head lines that the change adds; a hunk that only deletes marks the lines around the cut.
export const changedLines = (hunks: Hunk[]) =>
  new Set(
    hunks.flatMap(({ newStart, newCount }) =>
      newCount
        ? Array.from({ length: newCount }, (_, i) => newStart + i)
        : [newStart, newStart + 1],
    ),
  );

// The base line of head line `line`, through the hunks; none when the change adds the line.
const baseLine = (line: number, hunks: Hunk[]) => {
  let shift = 0;
  for (const { oldCount, newStart, newCount } of hunks) {
    const end = newStart + newCount;
    if (newCount && line >= newStart && line < end) return undefined;
    if (newCount ? end <= line : newStart < line) shift += newCount - oldCount;
  }
  return line - shift;
};

// The `Where` of `fn` in the base: the function of the same name, or else the function at its
// base line and column. A line that the change does not add keeps its text, so its columns too.
export const baseWhere = (fn: Fn, change: Change, base: Tree) => {
  if (!change.oldPath) return undefined;
  const functions = base.functions.get(change.oldPath) ?? [];
  const named = functions.filter((other) => fn.name && other.name === fn.name);
  if (named.length === 1) return named[0].where;
  const line = baseLine(fn.line, change.hunks);
  return functions.find(
    (other) => other.line === line && other.column === fn.column,
  )?.where;
};
