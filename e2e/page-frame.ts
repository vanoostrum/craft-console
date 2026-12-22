import { expect, type Page } from "@playwright/test";
import { READ_AT, SHADE_BY_COST, SHADE_BY_TIME } from "./page-copy";

// The checks of the page frame that the page tests share: the top bar, the
// Shade by switch, and the missing "Read at" line.
// Expected values are written by hand, not imported from `src/`.

/**
 * The logo, both tabs with their hrefs, and `current` as the one current tab,
 * or no current tab when `current` is null, as on the error page.
 */
export async function expectTopBar(
  page: Page,
  current: "Projects" | "Craft versions" | null,
) {
  await expect(page.locator("header .logo")).toHaveText("craft://console");
  const tabs = page.getByRole("navigation", { name: "Main" });
  await expect(tabs.getByRole("link", { name: "Projects" })).toHaveAttribute(
    "href",
    "/",
  );
  await expect(
    tabs.getByRole("link", { name: "Craft versions" }),
  ).toHaveAttribute("href", "/versions");
  const currentTab = tabs.locator('[aria-current="page"]');
  if (current === null) return expect(currentTab).toHaveCount(0);
  await expect(currentTab).toHaveCount(1);
  await expect(currentTab).toHaveText(current);
}

/** The Shade by switch links to `path` and `path?shade=time`, with `current` chosen. */
export async function expectShadeSwitch(
  page: Page,
  path: string,
  current: typeof SHADE_BY_COST | typeof SHADE_BY_TIME,
) {
  const toggle = page.getByRole("group", { name: "Shade by" });
  await expect(
    toggle.getByRole("link", { name: SHADE_BY_COST }),
  ).toHaveAttribute("href", path);
  await expect(
    toggle.getByRole("link", { name: SHADE_BY_TIME }),
  ).toHaveAttribute("href", `${path}?shade=time`);
  await expect(toggle.locator('[aria-current="true"]')).toHaveText(current);
}

/** No page shows when the app read the data. */
export async function expectNoReadAt(page: Page) {
  await expect(page.locator(".read-at")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(READ_AT);
}
