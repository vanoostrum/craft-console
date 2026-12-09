// `pnpm metrics`: print Craft Console's metric report, as **Metric report** in `craft:rules` says.
//
// - `pnpm metrics` prints the PR form against the merge base of `origin/main` and `HEAD`.
//   `--base <ref>` takes another ref.
// - `pnpm metrics --codebase` prints the codebase form of the whole repo.
//
// It measures the tracked `*.ts` and `*.tsx` files, as the `nextjs` profile's `## Metrics` says:
// `complexity` with ESLint's `complexity` rule and the project's own ESLint config, `crap` with that
// complexity and the line coverage of Vitest's V8 coverage, `duplication` with jscpd, and
// `file length` as the line count. The base runs in a temporary git worktree. Uncommitted changes
// to tracked files are measured, and `Head:` then ends with `-dirty`. A tool that cannot run gives
// a `Not measured:` line, and the script still exits 0.
// Node 22.18+ runs this file with its built-in type stripping (see `engines`).
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import ts from "typescript";
import { z } from "zod";

const METRICS = ["complexity", "crap", "duplication", "file length"] as const;
type Metric = (typeof METRICS)[number];
const NEW = "—";
const MIN_TOKENS = "50";
// The ESLint node types of a function; a class field initializer or static block is no function.
const FUNCTION_NODES = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);
// `duplication` skips the tests, and `crap` also skips `src/app/` and `scripts/`: Playwright
// covers `src/app/` over HTTP, and Vitest cannot see that coverage.
const TESTS = /^(e2e|tests)\/|\.test\.ts$/;
const NO_CRAP = /^(src\/app|scripts|e2e|tests)\/|\.test\.ts$/;
const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

const EslintOutput = z.array(
  z.object({
    filePath: z.string(),
    messages: z.array(
      z.object({
        ruleId: z.string().nullable(),
        line: z.number(),
        column: z.number(),
        nodeType: z.string().nullable().optional(),
        message: z.string(),
      }),
    ),
  }),
);
const CoverageOutput = z.record(
  z.string(),
  z.object({
    statementMap: z.record(
      z.string(),
      z.object({ start: z.object({ line: z.number() }) }),
    ),
    s: z.record(z.string(), z.number()),
  }),
);
const Side = z.object({ name: z.string(), start: z.number(), end: z.number() });
const JscpdOutput = z.object({
  duplicates: z.array(z.object({ firstFile: Side, secondFile: Side })),
});
const PackageJson = z.object({ version: z.string() });

type Tools = {
  eslint?: string;
  vitest?: string;
  coverage?: string;
  jscpd?: string;
};
type Fn = {
  name?: string;
  where: string;
  line: number;
  column: number;
  start: number;
  end: number;
  complexity: number;
};
type Tree = {
  values: Map<Metric, Map<string, string>>;
  functions: Map<string, Fn[]>;
  gaps: Map<Metric, string>;
};
type Hunk = {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
};
type Change = { path: string; oldPath?: string; hunks: Hunk[] };

// Set the value of `metric` at `where`, which is a file path or a function's `Where`.
const setValue = (tree: Tree, metric: Metric, where: string, value: string) => {
  const values = tree.values.get(metric) ?? new Map<string, string>();
  tree.values.set(metric, values.set(where, value));
};

const run = (command: string, args: string[], cwd: string) =>
  spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
  });

const git = (cwd: string, ...args: string[]) => {
  const result = run("git", args, cwd);
  if (result.status !== 0)
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout;
};

const json = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const bin = (root: string, tool: string) =>
  join(root, "node_modules", ".bin", tool);

const versionOf = (root: string, pkg: string) => {
  const file = join(root, "node_modules", pkg, "package.json");
  if (!existsSync(file)) return undefined;
  return PackageJson.safeParse(json(readFileSync(file, "utf8"))).data?.version;
};

const tools = (root: string): Tools => ({
  eslint: versionOf(root, "eslint"),
  vitest: versionOf(root, "vitest"),
  coverage: versionOf(root, "@vitest/coverage-v8"),
  jscpd: existsSync(bin(root, "jscpd")) ? versionOf(root, "jscpd") : undefined,
});

const measured = (path: string) =>
  /\.tsx?$/.test(path) &&
  !path.startsWith(".next/") &&
  !path.endsWith("next-env.d.ts");

const trackedFiles = (root: string) =>
  git(root, "ls-files", "-z", "--", "*.ts", "*.tsx")
    .split("\0")
    .filter((path) => path && measured(path) && existsSync(join(root, path)))
    .sort();

const lineCount = (text: string) =>
  text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

// The position where ESLint's `complexity` message puts the head of `node`.
const headOf = (node: ts.FunctionLikeDeclaration, source: ts.SourceFile) => {
  const parent = node.parent;
  if (ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent))
    return parent.getStart(source);
  if (ts.isArrowFunction(node))
    return node.equalsGreaterThanToken.getStart(source);
  if (!ts.isFunctionDeclaration(node) && !ts.isFunctionExpression(node))
    return node.getStart(source);
  // ESTree puts `export` and `default` on the export statement, not on the function.
  const modifiers = node.modifiers ?? [];
  const kept = modifiers.filter(
    (modifier) =>
      modifier.kind !== ts.SyntaxKind.ExportKeyword &&
      modifier.kind !== ts.SyntaxKind.DefaultKeyword,
  );
  if (kept.length) return kept[0].getStart(source);
  const last = modifiers.at(-1);
  return last
    ? last.end + source.text.slice(last.end).search(/\S/)
    : node.getStart(source);
};

const nameOf = (node: ts.FunctionLikeDeclaration) => {
  if (ts.isConstructorDeclaration(node)) return "constructor";
  if (node.name && !ts.isComputedPropertyName(node.name)) return node.name.text;
  const parent = node.parent;
  const named =
    ts.isVariableDeclaration(parent) ||
    ts.isPropertyAssignment(parent) ||
    ts.isPropertyDeclaration(parent);
  if (named && !ts.isComputedPropertyName(parent.name))
    return ts.isIdentifier(parent.name) ? parent.name.text : undefined;
  return undefined;
};

type Head = {
  name?: string;
  line: number;
  column: number;
  start: number;
  end: number;
};

// Each function of `text` that has a body, by the line and column of its head.
const functionHeads = (path: string, text: string) => {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const heads = new Map<string, Head>();
  const lineOf = (position: number) =>
    source.getLineAndCharacterOfPosition(position);
  const visit = (node: ts.Node) => {
    if (ts.isFunctionLike(node) && "body" in node && node.body) {
      const head = lineOf(headOf(node, source));
      heads.set(`${head.line + 1}:${head.character + 1}`, {
        name: nameOf(node),
        line: head.line + 1,
        column: head.character + 1,
        start: lineOf(node.getStart(source)).line + 1,
        end: lineOf(node.getEnd()).line + 1,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return heads;
};

// Name each function `<path>:<name>`, or `<path>:<line>` when it has no name of its own in the
// file, or `<path>:<line>:<column>` when another such function starts on its line.
const withWhere = (path: string, functions: Omit<Fn, "where">[]): Fn[] => {
  const names = new Map<string, number>();
  for (const { name } of functions)
    if (name) names.set(name, (names.get(name) ?? 0) + 1);
  const named = (fn: Omit<Fn, "where">) =>
    fn.name !== undefined && names.get(fn.name) === 1;
  const lines = new Map<number, number>();
  for (const fn of functions.filter((fn) => !named(fn)))
    lines.set(fn.line, (lines.get(fn.line) ?? 0) + 1);
  return functions.map((fn) => {
    if (named(fn)) return { ...fn, where: `${path}:${fn.name}` };
    const column = lines.get(fn.line) === 1 ? "" : `:${fn.column}`;
    return { ...fn, where: `${path}:${fn.line}${column}` };
  });
};

type EslintMessage = z.infer<typeof EslintOutput>[number]["messages"][number];

const functionsOf = (path: string, text: string, messages: EslintMessage[]) => {
  const heads = functionHeads(path, text);
  const found: Omit<Fn, "where">[] = [];
  for (const message of messages) {
    const complexity = message.message.match(/complexity of (\d+)/)?.[1];
    const head = heads.get(`${message.line}:${message.column}`);
    if (
      message.ruleId === "complexity" &&
      FUNCTION_NODES.has(message.nodeType ?? "") &&
      complexity &&
      head
    )
      found.push({ ...head, complexity: Number(complexity) });
  }
  return withWhere(path, found);
};

const measureComplexity = (root: string, files: string[], tree: Tree) => {
  const args = ["--rule", "complexity: [warn, 0]", "--format", "json"];
  const result = run(
    bin(root, "eslint"),
    [...args, "--no-warn-ignored", ...files],
    root,
  );
  const parsed = EslintOutput.safeParse(json(result.stdout));
  if (!parsed.success) {
    const reason =
      result.status === 2 ? "eslint failed" : "eslint output did not parse";
    tree.gaps.set("complexity", reason).set("crap", reason);
    return;
  }
  const base = realpathSync(root);
  for (const { filePath, messages } of parsed.data) {
    const path = relative(base, realpathSync(filePath));
    const functions = functionsOf(
      path,
      readFileSync(filePath, "utf8"),
      messages,
    );
    tree.functions.set(path, functions);
    for (const fn of functions)
      setValue(tree, "complexity", fn.where, String(fn.complexity));
  }
};

// The covered state of each line that holds a statement, by file; a line is covered when one of
// its statements ran.
const coveredLines = (root: string, files: string[], tree: Tree) => {
  const dir = mkdtempSync(join(tmpdir(), "metric-coverage-"));
  try {
    const result = run(
      bin(root, "vitest"),
      [
        "run",
        "--coverage",
        "--coverage.reporter=json",
        `--coverage.reportsDirectory=${dir}`,
        ...files.map((path) => `--coverage.include=${path}`),
        "--passWithNoTests",
      ],
      root,
    );
    if (result.status !== 0) {
      tree.gaps.set("crap", "vitest failed");
      return undefined;
    }
    const report = join(dir, "coverage-final.json");
    const parsed = CoverageOutput.safeParse(
      existsSync(report) ? json(readFileSync(report, "utf8")) : undefined,
    );
    if (!parsed.success) {
      tree.gaps.set("crap", "vitest output did not parse");
      return undefined;
    }
    const base = realpathSync(root);
    const lines = new Map<string, Map<number, boolean>>();
    for (const [file, { statementMap, s }] of Object.entries(parsed.data)) {
      const covered = new Map<number, boolean>();
      for (const [id, { start }] of Object.entries(statementMap))
        covered.set(
          start.line,
          (covered.get(start.line) ?? false) || (s[id] ?? 0) > 0,
        );
      lines.set(relative(base, realpathSync(file)), covered);
    }
    return lines;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

// complexity² × (1 − coverage)³ + complexity. A file that coverage never saw ran none of its lines.
const crap = (fn: Fn, covered: Map<number, boolean> | undefined) => {
  const statements = [...(covered ?? new Map<number, boolean>())].filter(
    ([line]) => line >= fn.start && line <= fn.end,
  );
  const ran = statements.filter(([, hit]) => hit).length;
  const coverage = !covered
    ? 0
    : statements.length
      ? ran / statements.length
      : 1;
  return fn.complexity ** 2 * (1 - coverage) ** 3 + fn.complexity;
};

const measureCrap = (root: string, tree: Tree) => {
  const files = [...tree.functions.keys()].filter(
    (path) => !NO_CRAP.test(path),
  );
  if (!files.length) return;
  const lines = coveredLines(root, files, tree);
  if (!lines) return;
  for (const path of files)
    for (const fn of tree.functions.get(path) ?? [])
      setValue(tree, "crap", fn.where, crap(fn, lines.get(path)).toFixed(1));
};

// The lines of each file that are in a clone of the jscpd report.
const clonedLines = (root: string, report: z.infer<typeof JscpdOutput>) => {
  const base = realpathSync(root);
  const cloned = new Map<string, Set<number>>();
  for (const clone of report.duplicates)
    for (const side of [clone.firstFile, clone.secondFile]) {
      const path = relative(base, realpathSync(side.name));
      const lines = cloned.get(path) ?? new Set<number>();
      for (let line = side.start; line <= side.end; line++) lines.add(line);
      cloned.set(path, lines);
    }
  return cloned;
};

const measureDuplication = (
  root: string,
  all: string[],
  files: string[],
  tree: Tree,
) => {
  const dir = mkdtempSync(join(tmpdir(), "metric-jscpd-"));
  try {
    const args = ["--min-tokens", MIN_TOKENS, "--format", "typescript,tsx"];
    const result = run(
      bin(root, "jscpd"),
      [
        ...args,
        "--reporters",
        "json",
        "--absolute",
        "--silent",
        "--output",
        dir,
        ...all,
      ],
      root,
    );
    if (result.status !== 0)
      return tree.gaps.set("duplication", "jscpd failed");
    const report = join(dir, "jscpd-report.json");
    const parsed = JscpdOutput.safeParse(
      existsSync(report)
        ? json(readFileSync(report, "utf8"))
        : { duplicates: [] },
    );
    if (!parsed.success)
      return tree.gaps.set("duplication", "jscpd output did not parse");
    const cloned = clonedLines(root, parsed.data);
    for (const path of files)
      setValue(tree, "duplication", path, String(cloned.get(path)?.size ?? 0));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

// Measure `files` of the tree at `root`; `duplication` looks for clones in all its tracked files.
const measure = (root: string, files: string[], found: Tools): Tree => {
  const tree: Tree = {
    values: new Map(),
    functions: new Map(),
    gaps: new Map(),
  };
  for (const path of files)
    setValue(
      tree,
      "file length",
      path,
      String(lineCount(readFileSync(join(root, path), "utf8"))),
    );
  if (!files.length) return tree;
  if (found.eslint) measureComplexity(root, files, tree);
  if (found.eslint && found.vitest && found.coverage && !tree.gaps.has("crap"))
    measureCrap(root, tree);
  const sources = trackedFiles(root).filter((path) => !TESTS.test(path));
  if (found.jscpd)
    measureDuplication(
      root,
      sources,
      files.filter((path) => !TESTS.test(path)),
      tree,
    );
  return tree;
};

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
const changes = (root: string, base: string): Change[] => {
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
const changedLines = (hunks: Hunk[]) =>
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
const baseWhere = (fn: Fn, change: Change, base: Tree) => {
  if (!change.oldPath) return undefined;
  const functions = base.functions.get(change.oldPath) ?? [];
  const named = functions.filter((other) => fn.name && other.name === fn.name);
  if (named.length === 1) return named[0].where;
  const line = baseLine(fn.line, change.hunks);
  return functions.find(
    (other) => other.line === line && other.column === fn.column,
  )?.where;
};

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
const notMeasured = (found: Tools, trees: Record<string, Tree>) => {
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

const withWorktree = <T>(
  root: string,
  commit: string,
  inside: (path: string) => T,
) => {
  const dir = mkdtempSync(join(tmpdir(), "metric-base-"));
  const path = join(dir, "base");
  git(root, "worktree", "add", "--detach", "--quiet", path, commit);
  try {
    // The base runs its own code with the checkout's dependencies.
    if (existsSync(join(root, "node_modules")))
      symlinkSync(join(root, "node_modules"), join(path, "node_modules"));
    return inside(path);
  } finally {
    git(root, "worktree", "remove", "--force", path);
    rmSync(dir, { recursive: true, force: true });
  }
};

const PR_HEADER = ["| Metric | Where | Base | Head |", "|---|---|---|---|"];

const prReport = (root: string, ref: string, found: Tools) => {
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

const codebaseReport = (root: string, found: Tools) => {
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

const headLine = (root: string) => {
  const sha = git(root, "rev-parse", "HEAD").trim();
  const dirty = git(
    root,
    "status",
    "--porcelain",
    "--untracked-files=no",
  ).trim();
  return `Head: ${sha}${dirty ? "-dirty" : ""}`;
};

const toolsLine = (found: Tools) => {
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

const { values: options } = parseArgs({
  options: {
    base: { type: "string", default: "origin/main" },
    codebase: { type: "boolean", default: false },
  },
});
const root = git(process.cwd(), "rev-parse", "--show-toplevel").trim();
const found = tools(root);
const body = options.codebase
  ? codebaseReport(root, found)
  : prReport(root, options.base, found);
console.log([headLine(root), toolsLine(found), "", ...body].join("\n"));
