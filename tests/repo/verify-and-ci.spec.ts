import { readdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { repoText, ROOT, section } from "./repo-text";

const skill = () => repoText(".claude/skills/project-verify/SKILL.md");
const ci = () => repoText(".github/workflows/ci.yml");

// The body of the job `name` in ci.yml, up to the next job.
const job = (name: string) => {
  const text = ci();
  const start = text.indexOf(`\n  ${name}:\n`);
  const rest = text.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}\S/);
  return start < 0 ? "" : next < 0 ? rest : rest.slice(0, next + 1);
};

const verifySection = () =>
  section(skill(), "Verify (same as the `checks` CI job)");

test("the verify skill runs pnpm metrics right after pnpm build", () => {
  expect(verifySection()).toMatch(/pnpm build[^\n]*\npnpm metrics/);
});

test("the verify skill says the metric report never fails the verify", () => {
  expect(verifySection()).toContain("never fails the verify");
});

test("the verify skill says how to print the codebase form and returns the report", () => {
  const report = section(skill(), "Metric report");
  expect(report).toContain("`--codebase`");
  expect(report).toContain("`--base <ref>`");
  expect(report).toContain("never fails the verify");
  expect(report).toContain("Return the report in full");
});

test("the verify skill names the repo project and tests/repo/", () => {
  expect(skill()).toContain(
    "`repo` (the tests of the repository's configuration and tools in `tests/repo/`)",
  );
  expect(section(skill(), "Notes")).toContain("`tests/repo/`");
});

test("the metrics job runs on pull requests against the PR base and writes the job summary", () => {
  const metrics = job("metrics");
  expect(metrics).toContain("if: github.event_name == 'pull_request'");
  expect(metrics).toContain("fetch-depth: 0");
  expect(metrics).toContain("uses: ./.github/actions/setup");
  expect(metrics).toContain(
    "pnpm --silent metrics --base ${{ github.event.pull_request.base.sha }}",
  );
  expect(metrics).toContain('>> "$GITHUB_STEP_SUMMARY"');
  expect(metrics).toContain("timeout-minutes: 15");
  expect(metrics).not.toContain("playwright");
});

test("CLAUDE.md names the metrics job, pnpm metrics, and tests/repo/", () => {
  const claude = repoText("CLAUDE.md");
  expect(claude).toContain("the `metrics` job");
  expect(claude).toContain("`pnpm metrics`");
  expect(claude).toContain("`tests/repo/`");
});

const JOBS = ["checks", "e2e", "metrics"];

// The composite actions in .github/actions/, as paths from the repo root.
const actionFiles = () =>
  readdirSync(`${ROOT}.github/actions`).map(
    (name) => `.github/actions/${name}/action.yml`,
  );

// An action pinned to a full commit SHA, with its release in a comment.
const PINNED_USES =
  /^\s*-? *uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/;

test("every action in CI is pinned to a commit SHA with its release in a comment", () => {
  for (const file of [".github/workflows/ci.yml", ...actionFiles()]) {
    const uses = repoText(file)
      .split("\n")
      .filter((line) => /^\s*-? *uses: /.test(line))
      .filter((line) => !/uses: \.\//.test(line));
    expect(uses.length, file).toBeGreaterThan(0);
    for (const line of uses) expect(line, file).toMatch(PINNED_USES);
  }
});

test("every CI job runs on the named image ubuntu-24.04", () => {
  const runsOn = ci().match(/runs-on: .*/g) ?? [];
  expect(runsOn).toHaveLength(JOBS.length);
  for (const line of runsOn) {
    expect(line).toBe("runs-on: ubuntu-24.04");
    expect(line).not.toMatch(/-latest$/);
  }
});

test("the e2e job leaves the server start to Playwright and keeps the fixture env", () => {
  const e2e = job("e2e");
  expect(e2e).not.toContain("pnpm start");
  expect(e2e).not.toContain("curl");
  expect(e2e).toContain("CONSOLE_DATA: fixtures");
  expect(e2e).toContain('CONSOLE_NOW: "2026-11-22T12:00:00Z"');
  const config = repoText("playwright.config.ts");
  expect(config).toContain("reuseExistingServer: !process.env.CI");
  expect(config).toContain('stdout: "pipe"');
});

test("each CI job checks out, then runs the shared setup action", () => {
  for (const name of JOBS) {
    const body = job(name);
    expect(body, name).toMatch(
      /uses: actions\/checkout@[^\n]*\n(?:\s+(?:with:|ref:|fetch-depth:)[^\n]*\n)*\s+- uses: \.\/\.github\/actions\/setup\n/,
    );
    expect(body, name).not.toContain("pnpm/action-setup");
    expect(body, name).not.toContain("actions/setup-node");
  }
});

test("the setup action sets up pnpm and Node from .nvmrc, then installs from the lockfile", () => {
  const action = repoText(".github/actions/setup/action.yml");
  expect(action).toContain('using: "composite"');
  const pnpm = action.indexOf("uses: pnpm/action-setup@");
  const node = action.indexOf("uses: actions/setup-node@");
  const install = action.indexOf("run: pnpm install --frozen-lockfile");
  expect(pnpm).toBeGreaterThan(-1);
  expect(node).toBeGreaterThan(pnpm);
  expect(install).toBeGreaterThan(node);
  expect(action).toContain("node-version-file: .nvmrc");
  expect(action).toContain("cache: pnpm");
});

test("the verify skill says the e2e server is reused only outside CI", () => {
  expect(skill()).toContain(
    "`playwright.config.ts` starts it with `pnpm start`, `CONSOLE_DATA=fixtures`, and `CONSOLE_NOW=2026-11-22T12:00:00Z` on port 3000. Outside CI, it reuses a server that already runs there. In CI, it always starts its own server.",
  );
});
