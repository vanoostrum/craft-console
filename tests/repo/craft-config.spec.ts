import { expect, test } from "@playwright/test";
import { repoText, tableRow } from "./repo-text";

const config = () => repoText(".claude/craft.md");

test("Stacks names the nextjs profile for the whole repo", () => {
  expect(tableRow(config(), "Stacks")).toEqual(["Stacks", "`/` → `nextjs`"]);
});

test("the required checks stay checks and e2e, without the metrics job", () => {
  expect(tableRow(config(), "Required CI checks")).toEqual([
    "Required CI checks",
    "`checks`, `e2e`",
  ]);
});
