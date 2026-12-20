import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { repoText, ROOT, section } from "./repo-text";

const RULE_SECTIONS: Record<string, string[]> = {
  Data: [
    "Register each fixture.",
    "One version order.",
    "One place for the stored no-repo value.",
  ],
  "Tests and checks": [
    "No real calls in tests.",
    "A fixed clock for fixtures.",
    "Keep the design checks strict.",
    "Playwright matches the image.",
    "One copy of a page's expected copy.",
    "One list of gallery pages.",
    "One way to run git.",
  ],
};
// Each `## In CLAUDE.md` bullet, with a phrase that its `CLAUDE.md` line holds.
const CLAUDE_RULES: Record<string, string> = {
  "Synthetic fixtures.": "Never copy data from the bucket or Linear",
  "pnpm with exact versions.":
    "Add dependencies with `pnpm add`, with an exact version.",
  "All checks pass.": "All must pass.",
  "Tests first.": "Write tests first.",
  "Test seams.": "**Test seams.**",
  "Coverage on every run.":
    "Vitest reports line and branch coverage on every run.",
  "Run the checks with the skill.":
    "How to run and verify: the `project-verify` skill.",
  "Unknown skills.":
    "If a skill is unknown, read `.claude/skills/<name>/SKILL.md`",
  "Every change through craft.": "Every code change goes through craft.",
};
// A rule from an approved lesson, as `craft:merge` writes it.
const LESSON_RULE =
  "- **Name the reader.** Each page names who reads it. Source: lesson, https://github.com/vanoostrum/craft-console/pull/12";
const LESSON_SOURCE =
  /Source: lesson, https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/;
const METRICS =
  "## Metrics\n\n| Metric | Threshold |\n| --- | --- |\n| `file length` | 900 |\n";
// A sentence this short, such as "All must pass.", is a phrase, not a copy.
const MIN_COPY_WORDS = 4;

const rules = () => repoText("docs/engineering.md");

const headings = (text: string) =>
  [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);

const bullets = (text: string, heading: string) =>
  section(text, heading)
    .split("\n- ")
    .slice(1)
    .map((chunk) => `- ${chunk.trim()}`);

const TAIL = ["Lessons", "Metrics", "In CLAUDE.md"];

// The ways the headings of `text` break the section order of craft:rules.
const orderProblems = (text: string) => {
  const found = headings(text);
  const tail = found.filter((heading) => TAIL.includes(heading));
  const expected = TAIL.filter((heading) => tail.includes(heading));
  return [
    found.at(-1) !== "In CLAUDE.md" && "In CLAUDE.md is not last",
    tail.join() !== expected.join() && `tail sections out of order: ${tail}`,
    found.slice(-tail.length).join() !== tail.join() &&
      "a topic section after the tail",
  ].filter((problem) => typeof problem === "string");
};

// The rule bullets of `text` that have no bold name or no `Source:`.
const bulletProblems = (text: string) =>
  headings(text)
    .filter((heading) => heading !== "In CLAUDE.md" && heading !== "Metrics")
    .flatMap((heading) => bullets(text, heading))
    .flatMap((bullet) => [
      ...(/^- \*\*.+?\*\* /.test(bullet) ? [] : [`no bold name: ${bullet}`]),
      ...(bullet.includes(" Source: ") ? [] : [`no source: ${bullet}`]),
    ]);

// The ways `text` breaks the `docs/engineering.md` format of craft:rules.
const formatProblems = (text: string) => {
  const lines = text.split("\n").filter(Boolean);
  const layer =
    "project rules win over the `nextjs` profile and the shared rules";
  return [
    ...(lines[0] === "# Engineering rules" ? [] : ["no title"]),
    ...(lines[1]?.includes(layer) ? [] : ["no layer line"]),
    ...orderProblems(text),
    ...bulletProblems(text),
  ];
};

const withLessons = () =>
  rules()
    .replace(
      "\n\n## Tests and checks\n",
      `\n${LESSON_RULE}\n\n## Tests and checks\n`,
    )
    .replace(
      "\n## In CLAUDE.md\n",
      `\n## Lessons\n\n${LESSON_RULE}\n\n## In CLAUDE.md\n`,
    );

test("docs/engineering.md passes every format check: the title, the layer line, the section order, and the bullets", () => {
  expect(formatProblems(rules())).toEqual([]);
});

test("the topic sections come in order, then In CLAUDE.md last", () => {
  expect(headings(rules())).toEqual([
    ...Object.keys(RULE_SECTIONS),
    "In CLAUDE.md",
  ]);
});

test("each section holds its rules by bold name, in order", () => {
  for (const [heading, names] of Object.entries(RULE_SECTIONS))
    expect(
      bullets(rules(), heading).map(
        (bullet) => bullet.match(/^- \*\*(.+?)\*\* /)?.[1],
      ),
    ).toEqual(names);
});

test("approved lessons in a topic section and in a Lessons section keep the format", () => {
  const text = withLessons();
  expect(formatProblems(text)).toEqual([]);
  for (const bullet of bullets(text, "Lessons"))
    expect(bullet).toMatch(LESSON_SOURCE);
});

test("a Metrics section sits between Lessons and In CLAUDE.md", () => {
  const right = withLessons().replace(
    "\n## In CLAUDE.md\n",
    `\n${METRICS}\n## In CLAUDE.md\n`,
  );
  expect(formatProblems(right)).toEqual([]);
  const early = withLessons().replace(
    "\n## Lessons\n",
    `\n${METRICS}\n## Lessons\n`,
  );
  expect(formatProblems(early)).toContain(
    "tail sections out of order: Metrics,Lessons,In CLAUDE.md",
  );
  const last = rules() + `\n${METRICS}`;
  expect(formatProblems(last)).toContain("In CLAUDE.md is not last");
});

test("no rule replaces a rule of the profile or the shared rules", () => {
  expect(rules()).not.toContain("Replaces:");
});

// The ADRs already hold their decisions, so no rule repeats one (owner feedback at the merge gate of PR 10).
test("no rule repeats an ADR", () => {
  expect(rules()).not.toContain("docs/adr/");
});

test("each path that a Source names exists in the repo", () => {
  const sources = [...rules().matchAll(/Source: (.+)$/gm)].flatMap((match) =>
    [...match[1].matchAll(/`([^`]+)`/g)].map((path) => path[1]),
  );
  expect(sources.length).toBeGreaterThan(0);
  for (const path of sources)
    expect(existsSync(join(ROOT, path)), path).toBe(true);
});

test("each In CLAUDE.md bullet links the CLAUDE.md line that holds its rule", () => {
  const claude = repoText("CLAUDE.md").split("\n");
  const linked = bullets(rules(), "In CLAUDE.md").map((bullet) =>
    bullet.match(
      /^- \*\*(.+?)\*\* \[CLAUDE\.md line (\d+)\]\(\.\.\/CLAUDE\.md\?plain=1#L(\d+)\)$/,
    ),
  );
  expect(linked.map((match) => match?.[1])).toEqual(Object.keys(CLAUDE_RULES));
  for (const match of linked) {
    const [, name, label, line] = match!;
    expect(label).toBe(line);
    expect(claude[Number(line) - 1], name).toContain(CLAUDE_RULES[name]);
  }
});

test("no sentence of CLAUDE.md is copied into the rules", () => {
  const text = rules().replace(/\s+/g, " ");
  const sentences = repoText("CLAUDE.md")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) =>
      sentence
        .replace(/^[-|#*\s]+/, "")
        .replace(/\*\*.+?\*\*/g, "")
        .trim(),
    )
    .filter((sentence) => sentence.split(" ").length >= MIN_COPY_WORDS);
  expect(sentences.length).toBeGreaterThan(0);
  for (const sentence of sentences)
    expect(text, sentence).not.toContain(sentence);
});
