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
import { parseArgs } from "node:util";
import {
  codebaseReport,
  headLine,
  prReport,
  toolsLine,
} from "./metric-report/report-text.ts";
import { git, tools } from "./metric-report/tool-runs.ts";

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
