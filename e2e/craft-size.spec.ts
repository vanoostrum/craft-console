import { expect, test, type Locator, type Page } from "@playwright/test";
import { SHADE_BY_TIME } from "./page-copy";

// The Craft size panel of the Craft versions page on the fixtures. The
// release metrics are in src/fixtures/releases/: eleven releases, 2.0.0 to
// 2.9.0. The values below are written by hand from those files.

const SUB = "/ per craft release · words for Markdown, lines for code";

const NOTE =
  "Each point is one craft release, measured at its tag. Words count Markdown: skill text and docs. Lines count code. Totals count every file of the repo. Point at a chart to read the values of one release.";

const VERSIONS = 11;

/** A chart: its title, its y-axis labels, and its readout at the newest release, one line per series. */
type Chart = { title: string; axis: string[]; readout: string[] };

const CHARTS: Chart[] = [
  {
    title: "Words",
    axis: ["20k", "10k", "0"],
    readout: ["skill text 19,400 ▲ 16% vs 2.8.2", "docs 4,600 ▲ 21% vs 2.8.2"],
  },
  {
    title: "Lines of code",
    axis: ["5k", "2.5k", "0"],
    readout: [
      "python 1,260 ▲ 21% vs 2.8.2",
      "python tests 4,210 ▲ 30% vs 2.8.2",
      "bash 48 ▲ 20% vs 2.8.2",
    ],
  },
  {
    title: "Tests",
    axis: ["500", "250", "0"],
    readout: ["tests 455 ▲ 35% vs 2.8.2"],
  },
  {
    title: "Total lines",
    axis: ["8k", "4k", "0"],
    readout: ["all files 7,940 ▲ 20% vs 2.8.2"],
  },
  {
    title: "Total words",
    axis: ["60k", "30k", "0"],
    readout: ["all files 56,800 ▲ 20% vs 2.8.2"],
  },
  {
    title: "Skill words",
    axis: ["8k", "4k", "0"],
    readout: ["rules 6,900 ▲ 19% vs 2.8.2"],
  },
];

/** The skills of the newest release by words, then `launch`, which 2.6.0 removed. */
const SKILLS = [
  "rules",
  "next",
  "spec",
  "plan",
  "build",
  "review",
  "merge",
  "brainstorm",
  "design",
  "launch",
];

const panel = (page: Page) => page.getByRole("region", { name: /^Craft size/ });
const chart = (page: Page, title: string) =>
  panel(page).locator("figure.chart", {
    has: page.locator(".chart-title", { hasText: new RegExp(`^${title}$`) }),
  });

/** The readout: the release, then one line per series. */
async function expectReadout(figure: Locator, at: string, lines: string[]) {
  await expect(figure.locator(".series li")).toHaveText([at, ...lines]);
}

async function expectPanel(page: Page) {
  const size = panel(page);
  await expect(size.getByRole("heading", { level: 2 })).toHaveText(
    `Craft size ${SUB}`,
  );
  // Under the cost table: the second panel of main.
  await expect(page.locator("main > section.panel").nth(1)).toHaveAttribute(
    "aria-labelledby",
    "size-title",
  );
  await expect(size.locator(".chart-title")).toHaveText(
    CHARTS.map((c) => c.title),
  );
  for (const { title, axis, readout } of CHARTS) {
    const figure = chart(page, title);
    await expectReadout(figure, "2.9.0", readout);
    await expect(figure.locator(".y-axis span")).toHaveText(axis);
    await expect(figure.locator(".x-axis span")).toHaveText(["2.0.0", "2.9.0"]);
    await expect(figure.getByRole("img")).toHaveAttribute(
      "aria-label",
      `${title} per craft release, 2.0.0 to 2.9.0`,
    );
    // One point per release per series, the newest one big.
    const series = readout.length;
    await expect(figure.locator("line.dot")).toHaveCount(VERSIONS * series);
    await expect(figure.locator("line.dot.big")).toHaveCount(series);
    await expect(figure.locator("line.crosshair")).toHaveCount(0);
  }
  await expect(size.locator("p.note")).toHaveText(NOTE);
  await expect(size.getByRole("status")).toHaveCount(0);
  await expect(size.getByRole("alert")).toHaveCount(0);
}

/** The skill picker's options, and the one it selects. */
async function expectPicker(page: Page, selected: string) {
  const select = panel(page).getByRole("combobox", { name: "Skill" });
  await expect(select.locator("option")).toHaveText(SKILLS);
  await expect(select).toHaveValue(selected);
}

test("/versions shows the Craft size panel under the cost table, with six charts at the newest release", async ({
  page,
}) => {
  await page.goto("/versions");
  await expectPanel(page);
  await expectPicker(page, "rules");
});

test("/versions?shade=time shows the same Craft size panel", async ({
  page,
}) => {
  await page.goto("/versions?shade=time");
  await expectPanel(page);
  await expect(panel(page).locator('input[name="shade"]')).toHaveValue("time");
});

test("the x-axis puts each release in version order, and a point in the middle sits between its neighbours", async ({
  page,
}) => {
  await page.goto("/versions");
  // The Tests line rises at each release, so its points' y fall left to right.
  const ys = await chart(page, "Tests")
    .locator("line.dot")
    .evaluateAll((dots) => dots.map((d) => Number(d.getAttribute("y1"))));
  expect(ys).toHaveLength(VERSIONS);
  expect([...ys].sort((a, b) => b - a)).toEqual(ys);
  // y-axis from 0: 455 of a top of 500 is 9% from the top.
  expect(ys.at(-1)).toBeCloseTo(9, 1);
});

/** Point at release `index` of the plot of `figure`. */
async function pointAt(figure: Locator, index: number) {
  const plot = figure.getByRole("img");
  const box = (await plot.boundingBox())!;
  await plot.hover({
    position: { x: (box.width * index) / (VERSIONS - 1), y: box.height / 2 },
  });
}

test("pointing at a plot moves the hairline and that chart's readout to the nearest release, and leaving shows the newest again", async ({
  page,
}) => {
  await page.goto("/versions");
  const words = chart(page, "Words");
  await pointAt(words, 6);
  await expectReadout(words, "2.7.0", [
    "skill text 14,900 ▲ 2% vs 2.6.0",
    "docs 3,700 ▲ 3% vs 2.6.0",
  ]);
  await expect(words.locator("line.crosshair")).toHaveAttribute("x1", "60.0");
  await expect(words.locator("line.dot.big")).toHaveCount(2);
  await expect(words.locator("line.dot.big").first()).toHaveAttribute(
    "x1",
    "60.0",
  );
  // The other charts stay at the newest release.
  await expectReadout(chart(page, "Tests"), "2.9.0", CHARTS[2].readout);

  await pointAt(words, 0);
  await expectReadout(words, "2.0.0", [
    "skill text 9,200 first version",
    "docs 700 first version",
  ]);

  await page.mouse.move(5, 5);
  await expectReadout(words, "2.9.0", CHARTS[0].readout);
  await expect(words.locator("line.crosshair")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("a tap on a plot moves the hairline and the readout to the nearest release", async ({
    page,
  }) => {
    await page.goto("/versions");
    const tests = chart(page, "Tests");
    const plot = tests.getByRole("img");
    await plot.scrollIntoViewIfNeeded();
    const box = (await plot.boundingBox())!;
    await plot.tap({
      position: { x: (box.width * 3) / (VERSIONS - 1), y: box.height / 2 },
    });
    await expectReadout(tests, "2.4.0", ["tests 124 ▲ 29% vs 2.3.0"]);
    await expect(tests.locator("line.crosshair")).toHaveAttribute("x1", "30.0");
  });
});

test("Show charts the picked skill and keeps the shade", async ({ page }) => {
  await page.goto("/versions?shade=time");
  await panel(page)
    .getByRole("combobox", { name: "Skill" })
    .selectOption("brainstorm");
  await panel(page).getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/\/versions\?skill=brainstorm&shade=time$/);
  await expectPicker(page, "brainstorm");
  const skill = chart(page, "Skill words");
  await expectReadout(skill, "2.9.0", ["brainstorm 900 ▲ 15% vs 2.8.2"]);
  // brainstorm starts at 2.4.0: its line starts there.
  await expect(skill.locator("line.dot")).toHaveCount(8);
  await expect(
    page.getByRole("group", { name: "Shade by" }).getByRole("link", {
      name: SHADE_BY_TIME,
    }),
  ).toHaveAttribute("aria-current", "true");
});

test("a skill that a later release removed shows no value at the newest release, and its line stops", async ({
  page,
}) => {
  await page.goto("/versions?skill=launch");
  await expectPicker(page, "launch");
  const skill = chart(page, "Skill words");
  await expectReadout(skill, "2.9.0", ["launch —"]);
  await expect(skill.locator("line.dot")).toHaveCount(5);
  await expect(skill.locator("line.dot.big")).toHaveCount(0);
  await expect(skill.locator(".y-axis span")).toHaveText(["500", "250", "0"]);
});

for (const query of [
  "",
  "?skill=",
  "?skill=..%2Fx",
  "?skill=unknown",
  "?skill=constructor",
  "?skill=spec&skill=plan",
])
  test(`/versions${query} charts the first skill`, async ({ page }) => {
    const response = await page.goto(`/versions${query}`);
    expect(response?.status()).toBe(200);
    await expectPicker(page, "rules");
    await expectReadout(chart(page, "Skill words"), "2.9.0", CHARTS[5].readout);
  });

test("a Shade by link goes to the other shade with the first skill", async ({
  page,
}) => {
  await page.goto("/versions?skill=spec");
  await expectReadout(chart(page, "Skill words"), "2.9.0", [
    "spec 2,300 ▲ 14% vs 2.8.2",
  ]);
  await page
    .getByRole("group", { name: "Shade by" })
    .getByRole("link", { name: SHADE_BY_TIME })
    .click();
  await expect(page).toHaveURL(/\/versions\?shade=time$/);
  await expectPicker(page, "rules");
});
