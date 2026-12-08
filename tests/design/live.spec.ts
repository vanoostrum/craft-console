import { expect, test } from "@playwright/test";
import {
  LiveStub,
  scenario,
  session,
  startLiveApp,
  withUnreadable,
  type Scenario,
} from "../../e2e/live-stub";
import { onePrimary, pageChecks, PLATFORMS } from "./checks";

// Projects and Craft versions on CONSOLE_DATA=live, against the synthetic
// stub, in the states the fixtures cannot reach: empty, error, and skipped
// files. These match design/pages/projects/ and design/pages/craft-versions/
// empty.html, error.html, and skipped-files.html.

const GOOD = scenario(
  [
    session("vanoostrum/alpha", "a1", ["ALP-1"]),
    session("vanoostrum/beta", "b1", ["BET-1"]),
  ],
  ["ALP-1", "BET-1"],
);
const BAD = "vanoostrum/alpha/sessions/bad-json/metadata.json";

const STATES: { name: string; scenario: Scenario; expect: string }[] = [
  { name: "empty", scenario: scenario([], []), expect: "td.empty-row, main p" },
  { name: "error", scenario: { ...GOOD, listStatus: 403 }, expect: ".notice.error" },
  {
    name: "skipped-files",
    scenario: withUnreadable(GOOD, { [BAD]: "not json" }),
    expect: ".notice",
  },
];

for (const state of STATES)
  test(`/ and /versions in the ${state.name} state`, async ({ page }) => {
    const stub = new LiveStub(state.scenario);
    await stub.start();
    try {
      const app = await startLiveApp(stub);
      try {
        for (const route of ["/", "/versions"])
          for (const platform of PLATFORMS) {
            await page.setViewportSize(platform);
            await page.goto(app.url + route);
            await expect(page.locator(state.expect).first()).toBeVisible();
            const where = `${route} (live, ${state.name})`;
            expect([
              ...(await pageChecks(page, where)),
              ...(await onePrimary(page, where)),
            ]).toEqual([]);
          }
      } finally {
        app.stop();
      }
    } finally {
      await stub.stop();
    }
  });
