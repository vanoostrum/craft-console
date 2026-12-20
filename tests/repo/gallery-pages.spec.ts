// The tests take the gallery pages from the one list, GALLERY_PAGES.
import { expect, test } from "@playwright/test";
import {
  presentTrackedFiles,
  TESTS,
} from "../../scripts/metric-report/tool-runs.ts";
import { repoText, ROOT } from "./repo-text";

const LIST = "tests/design/gallery.ts";
// This file names a lister and `design/` in its own examples.
const SELF = "tests/repo/gallery-pages.spec.ts";

// A file lists the gallery files when it calls a file lister, such as
// `readdirSync`, `opendir`, `globSync`, `new Glob(`, `git ls-files`, or
// `presentTrackedFiles`, and names `design/`, `.html`, a `"design"` pathspec, or
// `design` later on a `git ls-files` line, as in a shell string.
// The path can sit in a variable, as in the test that PR 14 fixed, so the two
// need not share a line.
const LISTER =
  /\b(?:readdir|opendir|glob)\w*\(|\bnew Glob\(|\bls-files\b|\b(?:presentTrackedFiles|trackedFiles)\(/;
const GALLERY_PATH =
  /design\/|\.html\b|["'`]design["'`]|\bls-files\b.*\bdesign\b/;
const listsGalleryFiles = (text: string) =>
  LISTER.test(text) && GALLERY_PATH.test(text);

// The test files that are in the working tree: the e2e tests, the repo and design tests, and the unit tests.
const testFiles = () =>
  presentTrackedFiles(ROOT, "e2e", "tests", "src").filter(
    (path) => TESTS.test(path) && /\.tsx?$/.test(path),
  );

test("the check finds a test that lists the gallery files itself", () => {
  const dir = 'const dir = "design/pages";';
  expect(listsGalleryFiles(`${dir}\nreaddirSync(join(ROOT, dir));`)).toBe(true);
  expect(listsGalleryFiles(repoText(LIST))).toBe(true);
  expect(listsGalleryFiles('readdirSync(".github/actions");')).toBe(false);
});

test("the check finds each other way to list the gallery files", () => {
  const listers = [
    'execFileSync("git", ["ls-files", "design"]);',
    'execSync("git ls-files design");',
    'execSync("git ls-files -- design");',
    "execSync(`git ls-files design`);",
    'opendirSync("design/pages");',
    'await opendir("design/pages");',
    'new Glob("design/**/*.html", {});',
    'presentTrackedFiles(ROOT, "design");',
    'trackedFiles(ROOT).filter((path) => path.startsWith("design/"));',
  ];
  for (const lister of listers) {
    expect(listsGalleryFiles(lister), lister).toBe(true);
  }
  expect(listsGalleryFiles('presentTrackedFiles(ROOT, "e2e", "tests");')).toBe(
    false,
  );
});

test(`no test lists the gallery files itself, outside ${LIST}`, () => {
  const files = testFiles();
  expect(files).toEqual(expect.arrayContaining([LIST, SELF]));
  const listing = files.filter(
    (path) => ![LIST, SELF].includes(path) && listsGalleryFiles(repoText(path)),
  );
  expect(listing).toEqual([]);
});
