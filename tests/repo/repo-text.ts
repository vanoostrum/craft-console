// Read the text of a repository file, for the tests of the repository's configuration.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));

export const repoText = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

// The cells of the table row whose first cell is `key`, without padding.
export const tableRow = (text: string, key: string) =>
  text
    .split("\n")
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
    .find((cells) => cells[0] === key);

// The body of the `## <heading>` section, up to the next `## ` heading.
export const section = (text: string, heading: string) => {
  const start = text.indexOf(`\n## ${heading}\n`);
  if (start < 0) return "";
  const body = text.slice(start + heading.length + 5);
  const end = body.indexOf("\n## ");
  return end < 0 ? body : body.slice(0, end);
};
