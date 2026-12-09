import { expect, test, type Page } from "@playwright/test";
import { ERROR_MARKER, startErrorApp, type App } from "./app-server";
import { expectTopBar } from "./page-frame";

// The error page, on an app whose CONSOLE_MAX_PLAN_EUR is wrong, so that every
// page throws. The 500 response body is Next.js's error shell: the browser
// renders the error page once the scripts run, so the tests check the page
// that the browser renders.

/** The start of the setting's error message, which the page must not show. */
const SETTING_MESSAGE = "is not a positive number of euros";

/** The notice copy of design/pages/error/default.html, with the id caught. */
const NOTICE =
  /^The page could not load\. Try again\. If the error stays, check the Console's settings and its server log\. Error id: (\S+)\.$/;

let app: App;
test.beforeAll(async () => {
  app = await startErrorApp();
});
test.afterAll(() => app.stop());

/** The error id that the notice of the error page shows. */
async function shownId(page: Page): Promise<string> {
  const notice = page.locator("main .notice.error");
  await expect(notice).toHaveText(NOTICE);
  return NOTICE.exec((await notice.textContent())!.trim())![1];
}

for (const path of ["/", "/versions", "/projects/vanoostrum/nap-time"])
  test(`${path} shows the error page in the app's look, with an id from the server log`, async ({
    page,
  }) => {
    const response = await page.goto(`${app.url}${path}`);
    expect(response!.status()).toBe(500);
    await expect(
      page.getByRole("heading", { level: 1, name: "Something went wrong" }),
    ).toHaveText(
      "Something went wrong / the Console hit an error it did not expect",
    );
    expect(await page.evaluate(() => document.title)).toBe(
      "Error · Craft Console",
    );
    await expectTopBar(page, null);
    await expect(page.getByRole("group", { name: "Shade by" })).toHaveCount(0);
    await expect(page.locator(".notice.error strong")).toHaveText(
      "The page could not load.",
    );
    const id = await shownId(page);
    expect(app.log()).toContain(`digest: '${id}'`);
  });

test("the error page shows neither the setting value nor its message", async ({
  page,
}) => {
  const response = await page.goto(`${app.url}/`);
  await expect(page.locator("main .notice.error")).toBeVisible();
  for (const html of [await response!.text(), await page.content()]) {
    expect(html).not.toContain(ERROR_MARKER);
    expect(html).not.toContain(SETTING_MESSAGE);
  }
});

test("Try again renders the page again without a reload, and shows the error page while the cause stays", async ({
  page,
}) => {
  await page.goto(`${app.url}/`);
  const button = page.getByRole("button", { name: "Try again" });
  await expect(button).toBeEnabled();
  await expect(button).toHaveClass("primary");
  await expect(button).toHaveCSS("cursor", "pointer");
  await page.evaluate(() => {
    (window as unknown as { marker: string }).marker = "before the click";
  });
  const retry = page.waitForRequest((request) =>
    request.url().includes("_rsc"),
  );
  await button.click();
  await retry;
  await expect(page.locator("main .notice.error")).toHaveText(NOTICE);
  expect(
    await page.evaluate(
      () => (window as unknown as { marker?: string }).marker,
    ),
  ).toBe("before the click");
});
