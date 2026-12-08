// The gallery and the app keep their own stylesheets, with the same tokens.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { ROOT, repoText } from "./repo-text";

const STYLESHEETS = ["design/gallery.css", "src/app/globals.css"];

const ROOT_BLOCK = /:root\s*\{[^}]*\}/;
const COMMENT = /\/\*[\s\S]*?\*\//g;

// The custom properties of the `:root` block, as `--name: value` in file order.
const tokens = (css: string) =>
  [
    ...(css.match(ROOT_BLOCK)?.[0] ?? "").matchAll(
      /(--[\w-]+)\s*:\s*([^;]+);/g,
    ),
  ].map(([, name, value]) => `${name}: ${value.replace(/\s+/g, " ").trim()}`);

// The rules outside `:root`, without comments.
const rulesOutsideRoot = (css: string) =>
  css.replace(COMMENT, "").replace(ROOT_BLOCK, "");

const htmlFiles = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".html"))
    .map((path) => `${dir}/${path}`);

test("both :root blocks list the same tokens, with the same values, in the same order", () => {
  const [gallery, app] = STYLESHEETS.map((path) => tokens(repoText(path)));
  expect(gallery.length).toBeGreaterThan(0);
  expect(app).toEqual(gallery);
});

for (const path of STYLESHEETS)
  test(`${path} has no colour literal outside :root`, () => {
    const rules = rulesOutsideRoot(repoText(path));
    expect(rules.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
    expect(rules.match(/rgba?\(/g) ?? []).toEqual([]);
  });

for (const path of STYLESHEETS)
  test(`no comment in ${path} names a ticket`, () => {
    const comments = repoText(path).match(COMMENT) ?? [];
    expect(
      comments.filter((comment) => /\b[A-Z]{2,}-\d+\b/.test(comment)),
    ).toEqual([]);
  });

test("the gallery defines exactly the mix bar widths that its pages use", () => {
  const defined = new Set(
    [...repoText("design/gallery.css").matchAll(/\.mix \.(w\d+)\s*\{/g)].map(
      ([, name]) => name,
    ),
  );
  const used = new Set(
    htmlFiles("design").flatMap((path) =>
      [...repoText(path).matchAll(/class="([^"]*)"/g)].flatMap(([, classes]) =>
        classes.split(/\s+/).filter((name) => /^w\d+$/.test(name)),
      ),
    ),
  );
  expect(used.size).toBeGreaterThan(0);
  expect([...defined].sort()).toEqual([...used].sort());
});

test("the app stylesheet has no mix bar width class", () => {
  expect(repoText("src/app/globals.css")).not.toMatch(/\.w\d+\b/);
});
