import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { repoText, ROOT, section } from "./repo-text";

// The craft-only line of craft 3, as the craft README "Upgrade to 3.0" gives it.
const CRAFT_ONLY_LINE =
  "Every code change goes through craft. Start with `craft:plan`, for one ticket or a bigger piece of work. Never edit code outside a craft step.";
// Craft 3 removed the spec step, so no file may send an agent to it.
const SPEC_STEP = "craft:spec";
const THIS_FILE = "tests/repo/craft-version.spec.ts";

const trackedFiles = () =>
  execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter(Boolean);

test("CLAUDE.md sends every code change to craft:plan", () => {
  expect(repoText("CLAUDE.md").split("\n")).toContain(CRAFT_ONLY_LINE);
});

test("the standing notes keep None yet and drop note=", () => {
  const config = repoText(".claude/craft.md");
  expect(section(config, "Standing notes").trim()).toBe(
    "None yet. A note here applies to every ticket.",
  );
  expect(config).not.toContain("note=");
});

test("no tracked file names the craft 2 spec step", () => {
  const naming = trackedFiles()
    .filter((path) => path !== THIS_FILE)
    .filter((path) => readFileSync(join(ROOT, path)).includes(SPEC_STEP));
  expect(naming).toEqual([]);
});
