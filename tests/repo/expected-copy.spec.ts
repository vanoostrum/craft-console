// A verify script imports the expected copy that the e2e tests check from
// e2e/page-copy.ts, and holds no string or regular expression literal of its
// own with the same text or pattern.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import * as PAGE_COPY from "../../e2e/page-copy";
import { repoText, ROOT } from "./repo-text";

const SCRIPTS = ".claude/skills/verify/scripts";
const VALUES: unknown[] = Object.values(PAGE_COPY);
const COPY_TEXTS = VALUES.filter((v) => typeof v === "string");
const COPY_PATTERNS = VALUES.filter((v) => v instanceof RegExp);

/**
 * The text of a string literal or of a template literal without a `${}`, also
 * as written in the source for `String.raw`, and the pattern of a regular
 * expression literal. Any other node has none.
 */
function literalTexts(node: ts.Node): string[] {
  if (ts.isStringLiteral(node)) return [node.text];
  if (ts.isNoSubstitutionTemplateLiteral(node))
    return [node.text, node.rawText ?? node.text];
  if (ts.isRegularExpressionLiteral(node))
    return [node.text.slice(1, node.text.lastIndexOf("/"))];
  return [];
}

/** `text` is a value of e2e/page-copy.ts, or the pattern or a match of a RegExp there. */
const isExpectedCopy = (text: string) =>
  COPY_TEXTS.includes(text) ||
  COPY_PATTERNS.some((p) => p.source === text || p.test(text));

/** The literals of a script that copy a value of e2e/page-copy.ts. */
function copies(text: string): string[] {
  const source = ts.createSourceFile(
    "script.mjs",
    text,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.JS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const copy = literalTexts(node).find(isExpectedCopy);
    if (copy !== undefined) found.push(copy);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

test("the check finds a copy of the expected copy in a script", () => {
  expect(copies('const last = rows.at(-1)[0] === "Total";')).toEqual(["Total"]);
  expect(copies("const want = `craft time`;")).toEqual(["craft time"]);
  expect(copies("const name = 'No repository';")).toEqual(["No repository"]);
  // A comment, a longer message, and an imported name are no copy.
  expect(
    copies(
      "// No repository last\nfailures.push(`${path} shades the Unknown version row`);\nconst t = TOTAL;",
    ),
  ).toEqual([]);
});

for (const text of [
  "Error · Craft Console",
  "Something went wrong / the Console hit an error it did not expect",
  "The page could not load.",
  "* Some cost is missing: claude-opus-6 is not in the price table. Its tokens are left out of the cost.",
])
  test(`the check finds a copy of "${text}"`, () => {
    expect(copies(`const want = ${JSON.stringify(text)};`)).toEqual([text]);
  });

// The pattern of ERROR_NOTICE and a notice that it matches, written by hand.
const NOTICE_PATTERN = String.raw`^The page could not load\. Try again\. If the error stays, check the Console's settings and its server log\. Error id: (\S+)\.$`;
const NOTICE_TEXT =
  "The page could not load. Try again. If the error stays, check the Console's settings and its server log. Error id: 1234567890.";

for (const [form, script, found] of [
  [
    "a regular expression literal",
    `const id = /${NOTICE_PATTERN}/.exec(text);`,
    NOTICE_PATTERN,
  ],
  [
    "a regular expression literal with a flag",
    `const id = /${NOTICE_PATTERN}/u.exec(text);`,
    NOTICE_PATTERN,
  ],
  [
    "a string literal with the pattern",
    `const id = new RegExp(${JSON.stringify(NOTICE_PATTERN)});`,
    NOTICE_PATTERN,
  ],
  [
    "a String.raw template with the pattern",
    `const id = new RegExp(String.raw\`${NOTICE_PATTERN}\`);`,
    NOTICE_PATTERN,
  ],
  [
    "a string literal with a matching text",
    `const want = ${JSON.stringify(NOTICE_TEXT)};`,
    NOTICE_TEXT,
  ],
])
  test(`the check finds a copy of the error notice as ${form}`, () => {
    expect(copies(script)).toEqual([found]);
  });

test("the check passes another regular expression and another notice", () => {
  expect(
    copies(
      'const order = /^[A-Z]+-\\d+/.exec(row);\nconst notice = "The page could not load the table.";',
    ),
  ).toEqual([]);
});

test(`no verify script in ${SCRIPTS} holds its own copy of the expected copy`, () => {
  const scripts = readdirSync(join(ROOT, SCRIPTS)).filter((name) =>
    name.endsWith(".mjs"),
  );
  expect(scripts).toEqual(
    expect.arrayContaining(["drive.mjs", "live.mjs", "page-checks.mjs"]),
  );
  const found = scripts
    .map((name) => [name, copies(repoText(`${SCRIPTS}/${name}`))])
    .filter(([, list]) => list.length > 0);
  expect(found).toEqual([]);
});
