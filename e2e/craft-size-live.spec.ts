import { expect, type Page } from "@playwright/test";
import {
  release,
  RELEASES,
  scenario,
  session,
  withFiles,
  withReleases,
} from "./live-stub";
import { liveTest } from "./live-test";

// The Craft size panel on CONSOLE_DATA=live, against the synthetic stub. The
// stub sessions have no segments, so the cost table shows its empty line.

const BASE = scenario(
  [session("vanoostrum/alpha", "a1", ["ALP-1"])],
  ["ALP-1"],
);

const THREE = [
  release("2.9.2", 100),
  release("2.10.0", 150),
  release("2.9.10", 120),
];

const test = liveTest(withReleases(BASE, THREE));

const COST_EMPTY = "No craft version has finished a ticket yet.";
const SIZE_EMPTY = "No craft release has size metrics yet.";
const NOTE =
  "Each point is one craft release, measured at its tag. Words count Markdown: skill text and docs. Lines count code. Totals count every file of the repo. Point at a chart to read the values of one release.";
const NO_TESTS_NOTE = `${NOTE} A release without a test count leaves a gap in the Tests chart.`;

const costPanel = (page: Page) =>
  page.getByRole("region", { name: /^Craft versions/ });
const sizePanel = (page: Page) =>
  page.getByRole("region", { name: /^Craft size/ });
const chart = (page: Page, title: string) =>
  sizePanel(page).locator("figure.chart", {
    has: page.locator(".chart-title", { hasText: new RegExp(`^${title}$`) }),
  });

/** The object path of a fetch of `name`, as the stub logs it. */
const fetchOf = (name: string) =>
  `/storage/v1/b/craft-transcripts/o/${encodeURIComponent(name)}?alt=media`;

test("charts the releases in version order, next to the cost table's empty line", async ({
  page,
  start,
}) => {
  const { url } = await start();
  await page.goto(`${url}/versions`);
  await expect(costPanel(page).locator("p.note")).toHaveText(COST_EMPTY);
  const tests = chart(page, "Tests");
  await expect(tests.locator(".x-axis span")).toHaveText(["2.9.2", "2.10.0"]);
  await expect(tests.locator(".series li")).toHaveText([
    "2.10.0",
    "tests 150 ▲ 25% vs 2.9.10",
  ]);
  await expect(tests.locator(".y-axis span")).toHaveText(["200", "100", "0"]);
  await expect(sizePanel(page).locator(".chart-title")).toHaveText([
    "Words",
    "Lines of code",
    "Tests",
    "Total lines",
    "Total words",
    "Skill words",
  ]);
  await expect(sizePanel(page).locator("p.note")).toHaveText(NOTE);
});

test("lists only the release folder of craft, and reads only metrics.json files there", async ({
  page,
  stub,
  start,
}) => {
  stub.answer(
    withFiles(withReleases(BASE, THREE), {
      [`${RELEASES}v2.11.0/notes.md`]: "not metrics",
      [`${RELEASES}latest/metrics.json`]: "not a version",
    }),
  );
  const { url } = await start();
  await page.goto(`${url}/versions`);
  await expect(chart(page, "Tests").locator(".x-axis span")).toHaveText([
    "2.9.2",
    "2.10.0",
  ]);
  const gcs = stub.reads("gcs").map((r) => r.path);
  expect(
    gcs.filter((path) =>
      path.includes(`prefix=${encodeURIComponent(RELEASES)}`),
    ),
  ).toHaveLength(1);
  expect(gcs.filter((path) => /notes\.md|latest/.test(path))).toEqual([]);
  await expect(sizePanel(page).getByRole("status")).toHaveCount(0);
});

test("with no release metrics in the bucket, shows the empty line, and the cost table is unchanged", async ({
  page,
  stub,
  start,
}) => {
  stub.answer(BASE);
  const { url } = await start();
  await page.goto(`${url}/versions`);
  await expect(sizePanel(page).locator("p.note")).toHaveText(SIZE_EMPTY);
  await expect(sizePanel(page).locator("figure")).toHaveCount(0);
  await expect(costPanel(page).locator("p.note")).toHaveText(COST_EMPTY);
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
});

test("a failed release listing shows the read error in the panel, and the cost table still shows", async ({
  page,
  stub,
  start,
}) => {
  stub.answer({
    ...withReleases(BASE, THREE),
    prefixStatus: { [RELEASES]: 403 },
  });
  const { url } = await start();
  await page.goto(`${url}/versions`);
  await expect(sizePanel(page).getByRole("alert")).toHaveText(
    "Could not read the release metrics: 403 Forbidden. The charts show no numbers until the release metrics can be read.",
  );
  await expect(sizePanel(page).locator("figure")).toHaveCount(0);
  await expect(sizePanel(page).locator("p.note")).toHaveCount(0);
  await expect(costPanel(page).locator("p.note")).toHaveText(COST_EMPTY);
  await expect(costPanel(page).getByRole("alert")).toHaveCount(0);
});

test("a metrics.json that cannot be fetched shows the read error in the panel", async ({
  page,
  stub,
  start,
}) => {
  stub.answer(
    withFiles(withReleases(BASE, THREE), {
      [`${RELEASES}v2.8.0/metrics.json`]: 500,
    }),
  );
  const { url } = await start();
  await page.goto(`${url}/versions`);
  await expect(sizePanel(page).getByRole("alert")).toHaveText(
    "Could not read the release metrics: 500 Internal Server Error. The charts show no numbers until the release metrics can be read.",
  );
  await expect(costPanel(page).locator("p.note")).toHaveText(COST_EMPTY);
});

test("a failed cost read says the table shows no numbers, and the Craft size panel still shows", async ({
  page,
  stub,
  start,
}) => {
  stub.answer({ ...withReleases(BASE, THREE), linearStatus: 500 });
  const { url } = await start();
  await page.goto(`${url}/versions`);
  await expect(costPanel(page).getByRole("alert")).toHaveText(
    "Could not read Linear: 500 Internal Server Error. The table shows no numbers until the transcript bucket and Linear can both be read.",
  );
  await expect(sizePanel(page).locator("figure")).toHaveCount(6);
  await expect(sizePanel(page).getByRole("alert")).toHaveCount(0);
});

test("unreadable release metrics files are no point, and a notice lists them; the cost table's notice lists its own", async ({
  page,
  stub,
  start,
}) => {
  const bad = [
    `${RELEASES}v2.8.0/metrics.json`,
    `${RELEASES}v2.8.1/metrics.json`,
    `${RELEASES}v2.8.2/metrics.json`,
  ];
  const badSession = "vanoostrum/alpha/sessions/bad-json/metadata.json";
  stub.answer(
    withFiles(withReleases(BASE, THREE), {
      [bad[0]]: "not json",
      [bad[1]]: release("2.8.1", 90, { format: 2 }).body,
      [bad[2]]: release("2.8.2", 90, { tests: "many" }).body,
      [badSession]: "not json",
    }),
  );
  const { url } = await start();
  await page.goto(`${url}/versions`);
  const notice = sizePanel(page).getByRole("status");
  await expect(notice).toContainText(
    "3 release metrics files could not be read and are not counted:",
  );
  await expect(notice.locator("li")).toHaveText(bad);
  const tests = chart(page, "Tests");
  await expect(tests.locator("line.dot")).toHaveCount(3);
  await expect(tests.locator(".x-axis span")).toHaveText(["2.9.2", "2.10.0"]);
  await expect(costPanel(page).getByRole("status")).toContainText(
    "1 session file could not be read and is not counted:",
  );
  await expect(costPanel(page).locator("p.note")).toHaveText(COST_EMPTY);
});

test("one unreadable release metrics file gets the singular notice", async ({
  page,
  stub,
  start,
}) => {
  const bad = `${RELEASES}v2.8.0/metrics.json`;
  stub.answer(withFiles(withReleases(BASE, THREE), { [bad]: "{}" }));
  const { url } = await start();
  await page.goto(`${url}/versions`);
  const notice = sizePanel(page).getByRole("status");
  await expect(notice).toContainText(
    "1 release metrics file could not be read and is not counted:",
  );
  await expect(notice.locator("li")).toHaveText([bad]);
});

test("a release with no test count leaves a gap in the Tests line, and its readout shows — with no change line", async ({
  page,
  stub,
  start,
}) => {
  stub.answer(
    withReleases(BASE, [
      release("2.0.0", 100),
      release("2.1.0", 110, { tests: null, tests_error: "pytest failed" }),
      release("2.2.0", 120),
      release("2.3.0", 130, { tests: null, tests_error: "pytest failed" }),
    ]),
  );
  const { url } = await start();
  await page.goto(`${url}/versions`);
  const tests = chart(page, "Tests");
  await expect(tests.locator(".series li")).toHaveText(["2.3.0", "tests —"]);
  await expect(tests.locator("polyline")).toHaveCount(2);
  await expect(tests.locator("line.dot")).toHaveCount(2);
  await expect(tests.locator("line.dot.big")).toHaveCount(0);
  // The release after the gap compares with the nearest older test count.
  const plot = tests.getByRole("img");
  const box = (await plot.boundingBox())!;
  await plot.hover({ position: { x: (box.width * 2) / 3, y: box.height / 2 } });
  await expect(tests.locator(".series li")).toHaveText([
    "2.2.0",
    "tests 120 ▲ 20% vs 2.0.0",
  ]);
  // The other charts have a value at every release.
  await expect(chart(page, "Total lines").locator("line.dot")).toHaveCount(4);
  await expect(sizePanel(page).locator("p.note")).toHaveText(NO_TESTS_NOTE);
});

test("after a read that failed on one metrics.json, the next load lists again and fetches only that file and the new one", async ({
  page,
  stub,
  start,
}) => {
  const [r1, r2, r3] = [
    release("2.8.0", 100),
    release("2.8.1", 110),
    release("2.9.0", 130),
  ];
  stub.answer(withFiles(withReleases(BASE, [r1]), { [r2.path]: 500 }));
  const { url } = await start();
  await page.goto(`${url}/versions`);
  await expect(sizePanel(page).getByRole("alert")).toContainText(
    "500 Internal Server Error",
  );

  stub.answer(withReleases(BASE, [r1, r2, r3]));
  await page.reload();
  const tests = chart(page, "Tests");
  await expect(tests.locator(".series li")).toHaveText([
    "2.9.0",
    "tests 130 ▲ 18% vs 2.8.1",
  ]);
  await expect(sizePanel(page).getByRole("alert")).toHaveCount(0);
  const paths = stub.reads("gcs").map((r) => r.path);
  const count = (name: string) =>
    paths.filter((path) => path === fetchOf(name)).length;
  expect([r1, r2, r3].map((r) => count(r.path))).toEqual([1, 2, 1]);
  expect(
    paths.filter((path) =>
      path.includes(`prefix=${encodeURIComponent(RELEASES)}`),
    ),
  ).toHaveLength(2);
});
