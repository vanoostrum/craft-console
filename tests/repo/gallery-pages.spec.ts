// The tests take the gallery pages from the one list, GALLERY_PAGES.
import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { repoText, ROOT } from "./repo-text";

const LIST = "tests/design/gallery.ts";
// This file names a lister and `design/` in its own examples.
const SELF = "tests/repo/gallery-pages.spec.ts";

// A file lists the gallery files when it calls a file lister, such as
// `readdirSync` or `globSync`, and names `design/` or `.html`. The path can sit
// in a variable, as in the test that PR 14 fixed, so the two need not share a line.
const LISTER = /\b(?:readdir|glob)\w*\(/;
const GALLERY_PATH = /design\/|\.html\b/;
const listsGalleryFiles = (text: string) =>
  LISTER.test(text) && GALLERY_PATH.test(text);

// The tracked TypeScript files of the tests, the e2e tests, and the unit tests.
const testFiles = () =>
  execFileSync("git", ["ls-files", "e2e", "tests", "src/**/*.test.ts"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter((path) => /\.tsx?$/.test(path));

test("the check finds a test that lists the gallery files itself", () => {
  const dir = 'const dir = "design/pages";';
  expect(listsGalleryFiles(`${dir}\nreaddirSync(join(ROOT, dir));`)).toBe(true);
  expect(listsGalleryFiles(repoText(LIST))).toBe(true);
  expect(listsGalleryFiles('readdirSync(".github/actions");')).toBe(false);
});

test(`no test lists the gallery files itself, outside ${LIST}`, () => {
  const files = testFiles();
  expect(files).toEqual(expect.arrayContaining([LIST, SELF]));
  const listing = files.filter(
    (path) => ![LIST, SELF].includes(path) && listsGalleryFiles(repoText(path)),
  );
  expect(listing).toEqual([]);
});
