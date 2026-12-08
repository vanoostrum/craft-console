import { expect, test } from "@playwright/test";
import { z } from "zod";
import { repoText } from "./repo-text";

const PackageJson = z.object({
  engines: z.object({ node: z.string() }),
  dependencies: z.record(z.string(), z.string()),
  devDependencies: z.record(z.string(), z.string()),
});

const pkg = () => PackageJson.parse(JSON.parse(repoText("package.json")));

const EXACT_VERSION = /^\d+\.\d+\.\d+$/;

test("every dependency in package.json is pinned to an exact version", () => {
  const { dependencies, devDependencies } = pkg();
  for (const [name, version] of Object.entries({
    ...dependencies,
    ...devDependencies,
  })) {
    expect(version, name).toMatch(EXACT_VERSION);
  }
});

test("the Node version agrees in engines, .nvmrc, the README, CLAUDE.md, and the verify skill", () => {
  const range = pkg().engines.node.match(/^>=((\d+)\.\d+)\.\d+ <(\d+)$/);
  expect(
    range,
    "engines.node is >=<major>.<minor>.<patch> <<major + 1>",
  ).not.toBeNull();
  const [, lowest, major, upper] = range!;
  expect(Number(upper)).toBe(Number(major) + 1);
  expect(repoText(".nvmrc").trim()).toBe(major);
  expect(repoText("README.md")).toContain(
    `Needs Node ${major}, ${lowest} or a later ${major}.x release (\`engines\` in \`package.json\`; \`.nvmrc\` selects Node ${major}), and corepack, which brings the pinned pnpm.`,
  );
  const wholeMajor = new RegExp(`Node ${major}(?![.\\d])`);
  expect(repoText("CLAUDE.md").split("\n")[19]).toMatch(wholeMajor);
  expect(
    repoText(".claude/skills/project-verify/SKILL.md").split("\n")[7],
  ).toMatch(wholeMajor);
});
