// Only src/lib/session-metadata.ts holds the stored no-repo value; other code gets it from repoSlug.
import { expect, test } from "@playwright/test";
import { presentTrackedFiles } from "../../scripts/metric-report/tool-runs.ts";
import { repoText, ROOT } from "./repo-text";

const HOLDER = "src/lib/session-metadata.ts";
// The parse test checks that SessionMetadata takes the stored value.
const PARSE_TEST = "src/lib/session-metadata.test.ts";
// The session fixtures hold the stored value as data.
const FIXTURES = "src/fixtures/";

// "no-repo" in quotes, as a string literal or a quoted name in a comment.
const QUOTED = /["'`]no-repo["'`]/;
// A CSS class name, such as the `no-repo` row class, is not the stored value.
const CLASS_NAME = /className=/;
// The URL form, such as "/projects/no-repo" or a template string that ends in /no-repo.
const URL_FORM = /\/no-repo["'`]/;
// A compare with the stored value, also on a className= line.
const COMPARE = /[=!]==?\s*["'`]no-repo["'`]|["'`]no-repo["'`]\s*[=!]==?/;

const writesStoredValue = (text: string) =>
  text
    .split("\n")
    .some(
      (line) =>
        URL_FORM.test(line) ||
        COMPARE.test(line) ||
        (QUOTED.test(line) && !CLASS_NAME.test(line)),
    );

const exempt = (path: string) =>
  path === HOLDER || path === PARSE_TEST || path.startsWith(FIXTURES);

test("the check finds a copy of the stored no-repo value", () => {
  expect(writesStoredValue('const repoSlug = (r) => r ?? "no-repo";')).toBe(
    true,
  );
  expect(writesStoredValue(repoText(HOLDER))).toBe(true);
  expect(
    writesStoredValue('className={row.repository === null ? "no-repo" : ""}'),
  ).toBe(false);
  expect(writesStoredValue("const slug = repoSlug(null);")).toBe(false);
});

test("the check finds the URL form of the stored no-repo value", () => {
  expect(writesStoredValue('<Link href="/projects/no-repo">')).toBe(true);
  expect(writesStoredValue("const href = `/projects/no-repo`;")).toBe(true);
  expect(writesStoredValue("const href = `${base}/no-repo`;")).toBe(true);
});

test("the check finds a compare with the stored no-repo value on a className= line", () => {
  expect(
    writesStoredValue('className={repo === "no-repo" ? "muted" : undefined}'),
  ).toBe(true);
  expect(
    writesStoredValue("className={'no-repo' !== repo ? undefined : \"muted\"}"),
  ).toBe(true);
  expect(
    writesStoredValue(
      'className={row.repository === null ? "no-repo" : undefined}',
    ),
  ).toBe(false);
});

test(`no TypeScript file in src/ writes the stored no-repo value, outside ${HOLDER}`, () => {
  const files = presentTrackedFiles(ROOT, "src").filter((path) =>
    /\.tsx?$/.test(path),
  );
  expect(files).toEqual(expect.arrayContaining([HOLDER, PARSE_TEST]));
  const copies = files.filter(
    (path) => !exempt(path) && writesStoredValue(repoText(path)),
  );
  expect(copies).toEqual([]);
});
