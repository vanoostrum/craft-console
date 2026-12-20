// A verify script imports the expected copy that the e2e tests check from
// e2e/page-copy.ts, and holds no string literal of its own with the same text.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import * as PAGE_COPY from "../../e2e/page-copy";
import { repoText, ROOT } from "./repo-text";

const SCRIPTS = ".claude/skills/verify/scripts";
const EXPECTED_COPY = new Set<string>(
  Object.values(PAGE_COPY).filter((v) => typeof v === "string"),
);

/** The string literals of a script, also template literals without a `${}`. */
function stringLiterals(text: string): string[] {
  const source = ts.createSourceFile(
    "script.mjs",
    text,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.JS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The string literals of a script that equal a value of e2e/page-copy.ts. */
const copies = (text: string) =>
  stringLiterals(text).filter((s) => EXPECTED_COPY.has(s));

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
