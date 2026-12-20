// Code, tests, and scripts run git only through `git` and `run`, and list tracked files only
// through `presentTrackedFiles`, all from scripts/metric-report/tool-runs.ts.
import { expect, test } from "@playwright/test";
import { presentTrackedFiles } from "../../scripts/metric-report/tool-runs.ts";
import { repoText, ROOT } from "./repo-text";

const HOLDER = "scripts/metric-report/tool-runs.ts";
// This file names each form in its own samples.
const SELF = "tests/repo/git-runs.spec.ts";
// The gallery pages guard names `git ls-files` in its pattern and samples, and runs no git.
const GALLERY_GUARD = "tests/repo/gallery-pages.spec.ts";
const EXEMPT = [HOLDER, SELF, GALLERY_GUARD];

// A `child_process` call whose command is git, such as `spawnSync("git", ...)` or
// `execSync("git status")`. The command may sit on the next line after the parenthesis.
const SPAWNS_GIT =
  /\b(?:spawn|spawnSync|exec|execSync|execFile|execFileSync)\(\s*["'`]git\b/;
const LISTS_TRACKED = /ls-files/;

const runsGitItself = (text: string) =>
  SPAWNS_GIT.test(text) || LISTS_TRACKED.test(text);

test("the check finds each form of a git run of its own", () => {
  const forms = [
    'spawnSync("git", args, { cwd });',
    "spawn('git', [\"log\"]);",
    'execFileSync("git", ["status"]);',
    "execFile('git', ['status'], done);",
    "execSync(`git rev-parse HEAD`);",
    'exec("git log", done);',
    'const out = spawnSync(\n  "git",\n  ["status"],\n);',
    'git(root, "ls-files", "-z");',
  ];
  for (const form of forms) expect(runsGitItself(form), form).toBe(true);
  expect(runsGitItself(repoText(HOLDER))).toBe(true);
});

test("the check passes the shared helpers and other commands", () => {
  const allowed = [
    'git(dir, "commit", "--quiet", "-m", "base");',
    'run("git", ["merge-base", "main", "HEAD"], root);',
    'presentTrackedFiles(ROOT, "src");',
    'spawnSync("node", [SCRIPT], { cwd });',
    'execFileSync("gcloud", ["storage", "ls"]);',
    'spawnSync("gitleaks", ["detect"]);',
  ];
  for (const text of allowed) expect(runsGitItself(text), text).toBe(false);
});

test(`no TypeScript or .mjs file runs git itself, outside ${HOLDER}`, () => {
  const files = presentTrackedFiles(ROOT, "*.ts", "*.tsx", "*.mjs");
  expect(files).toEqual(expect.arrayContaining(EXEMPT));
  const own = files.filter(
    (path) => !EXEMPT.includes(path) && runsGitItself(repoText(path)),
  );
  expect(own).toEqual([]);
});
