import { expect, test } from "@playwright/test";
import { repoText, section } from "./repo-text";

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

test("the verify skill runs pnpm metrics after pnpm build, and the report never fails it", () => {
  const verify = section(skill(), "Verify (same as the `checks` CI job)");
  expect(verify).toMatch(/pnpm build[^\n]*\npnpm metrics/);
  expect(verify).toContain("never fails the verify");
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
  expect(metrics).toContain("pnpm install --frozen-lockfile");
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
