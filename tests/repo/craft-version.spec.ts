import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { repoText, ROOT, section } from "./repo-text";

// The craft-only line of craft 3, as the craft README "Upgrade to 3.0" gives it.
const CRAFT_ONLY_LINE =
  "Every code change goes through craft. Start with `craft:plan`, for one ticket or a bigger piece of work. Never edit code outside a craft step.";
// Craft 3 removed the spec step, so no file may send an agent to it.
const SPEC_STEP = "craft:spec";
const THIS_FILE = "tests/repo/craft-version.spec.ts";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8" });

// The tracked files of the repo at `root` that name the spec step. A tracked file that is
// deleted but not staged has nothing to read, so it names nothing.
const filesNamingSpecStep = (root: string) =>
  git(root, "ls-files", "-z")
    .split("\0")
    .filter(Boolean)
    .filter((path) => path !== THIS_FILE)
    .filter((path) => existsSync(join(root, path)))
    .filter((path) => readFileSync(join(root, path)).includes(SPEC_STEP));

// A git repo with `files` committed, and `deleted` then removed from the working tree, unstaged.
const repoWith = (files: Record<string, string>, deleted: string[] = []) => {
  const dir = mkdtempSync(join(tmpdir(), "craft-version-"));
  for (const [path, text] of Object.entries(files))
    writeFileSync(join(dir, path), text);
  git(dir, "init", "--quiet");
  git(dir, "add", "-A");
  git(
    dir,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "--quiet",
    "--no-gpg-sign",
    "-m",
    "files",
  );
  for (const path of deleted) unlinkSync(join(dir, path));
  return dir;
};

const NAMING = `Run ${SPEC_STEP} first.\n`;
const PLAIN = "Run craft:plan first.\n";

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
  expect(filesNamingSpecStep(ROOT)).toEqual([]);
});

test.describe("the spec step scan", () => {
  test("lists a tracked file that names the spec step", () => {
    const dir = repoWith({ "names.md": NAMING, "plain.md": PLAIN });
    expect(filesNamingSpecStep(dir)).toEqual(["names.md"]);
  });

  test("skips a tracked file that is deleted and not staged", () => {
    const dir = repoWith({ "gone.md": NAMING, "plain.md": PLAIN }, ["gone.md"]);
    expect(filesNamingSpecStep(dir)).toEqual([]);
  });

  test("still lists a file that names the spec step next to a deleted file", () => {
    const dir = repoWith(
      { "gone.md": PLAIN, "names.md": NAMING, "plain.md": PLAIN },
      ["gone.md"],
    );
    expect(filesNamingSpecStep(dir)).toEqual(["names.md"]);
  });
});
