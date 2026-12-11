import { expect, test } from "@playwright/test";
import {
  LiveStub,
  release,
  RELEASES,
  scenario,
  session,
  startLiveApp,
  withFiles,
  withReleases,
  type Scenario,
} from "../../e2e/live-stub";
import { PLATFORMS, screenChecks } from "./checks";

// Projects and Craft versions on CONSOLE_DATA=live, against the synthetic
// stub, in the states the fixtures cannot reach: empty, error, and skipped
// files. These match design/pages/projects/ and design/pages/craft-versions/
// empty.html, error.html, and skipped-files.html, and the Craft size states
// of design/pages/craft-versions/size-*.html.

const GOOD = scenario(
  [
    session("vanoostrum/alpha", "a1", ["ALP-1"]),
    session("vanoostrum/beta", "b1", ["BET-1"]),
  ],
  ["ALP-1", "BET-1"],
);
const BAD = "vanoostrum/alpha/sessions/bad-json/metadata.json";

type State = { name: string; scenario: Scenario; expect: string; routes: string[] };

const BOTH = ["/", "/versions"];

const RELEASED = withReleases(GOOD, [
  release("2.8.0", 100),
  release("2.8.1", 110, { tests: null, tests_error: "pytest failed" }),
  release("2.9.0", 130),
]);

// The last three are the Craft size states of design/pages/craft-versions/size-*.html.
const STATES: State[] = [
  { name: "empty", scenario: scenario([], []), expect: "td.empty-row, main p", routes: BOTH },
  {
    name: "error",
    scenario: { ...GOOD, listStatus: 403 },
    expect: ".notice.error",
    routes: BOTH,
  },
  {
    name: "skipped-files",
    scenario: withFiles(GOOD, { [BAD]: "not json" }),
    expect: ".notice",
    routes: BOTH,
  },
  { name: "size-no-tests", scenario: RELEASED, expect: "figure.chart", routes: ["/versions"] },
  {
    name: "size-error",
    scenario: { ...RELEASED, prefixStatus: { [RELEASES]: 403 } },
    expect: ".notice.error",
    routes: ["/versions"],
  },
  {
    name: "size-skipped-files",
    scenario: withFiles(RELEASED, { [`${RELEASES}v2.7.0/metrics.json`]: "not json" }),
    expect: ".notice",
    routes: ["/versions"],
  },
];

for (const state of STATES)
  test(`${state.routes.join(" and ")} in the ${state.name} state`, async ({ page }) => {
    const stub = new LiveStub(state.scenario);
    await stub.start();
    try {
      const app = await startLiveApp(stub);
      try {
        for (const route of state.routes)
          for (const platform of PLATFORMS) {
            await page.setViewportSize(platform);
            await page.goto(app.url + route);
            await expect(page.locator(state.expect).first()).toBeVisible();
            expect(await screenChecks(page, `${route} (live, ${state.name})`)).toEqual([]);
          }
      } finally {
        app.stop();
      }
    } finally {
      await stub.stop();
    }
  });
