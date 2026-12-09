// The tool runs: measure a tree with ESLint, Vitest coverage, jscpd, and the line count.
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
import { z } from "zod";
import { type Fn, functionsOf } from "./function-heads.ts";

export const METRICS = [
  "complexity",
  "crap",
  "duplication",
  "file length",
] as const;
export type Metric = (typeof METRICS)[number];
const MIN_TOKENS = "50";
// `duplication` skips the tests, and `crap` also skips `src/app/` and `scripts/`: Playwright
// covers `src/app/` over HTTP, and Vitest cannot see that coverage.
export const TESTS = /^(e2e|tests)\/|\.test\.ts$/;
export const NO_CRAP = /^(src\/app|scripts|e2e|tests)\/|\.test\.ts$/;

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

export type Tools = {
  eslint?: string;
  vitest?: string;
  coverage?: string;
  jscpd?: string;
};

export type Tree = {
  values: Map<Metric, Map<string, string>>;
  functions: Map<string, Fn[]>;
  gaps: Map<Metric, string>;
};

// The value of `metric` at `where`, or none when the tree did not measure it there.
export const valueOf = (tree: Tree, metric: Metric, where: string) =>
  tree.values.get(metric)?.get(where);

// Set the value of `metric` at `where`, which is a file path or a function's `Where`.
const setValue = (tree: Tree, metric: Metric, where: string, value: string) => {
  const values = tree.values.get(metric) ?? new Map<string, string>();
  tree.values.set(metric, values.set(where, value));
};

export const run = (command: string, args: string[], cwd: string) =>
  spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
  });

export const git = (cwd: string, ...args: string[]) => {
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

export const tools = (root: string): Tools => ({
  eslint: versionOf(root, "eslint"),
  vitest: versionOf(root, "vitest"),
  coverage: versionOf(root, "@vitest/coverage-v8"),
  jscpd: existsSync(bin(root, "jscpd")) ? versionOf(root, "jscpd") : undefined,
});

export const measured = (path: string) =>
  /\.tsx?$/.test(path) &&
  !path.startsWith(".next/") &&
  !path.endsWith("next-env.d.ts");

export const trackedFiles = (root: string) =>
  git(root, "ls-files", "-z", "--", "*.ts", "*.tsx")
    .split("\0")
    .filter((path) => path && measured(path) && existsSync(join(root, path)))
    .sort();

const lineCount = (text: string) =>
  text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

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
export const measure = (root: string, files: string[], found: Tools): Tree => {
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

export const withWorktree = <T>(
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
