import { expect, test } from "@playwright/test";
import { openGalleryPage } from "../tests/design/gallery";

/**
 * The "Projects" crumb link takes the link colours of every other text link:
 * `--accent` at rest and `--accent-hover` on hover, in the app and in the
 * gallery, so the two agree.
 */

/** `--accent`, #7fb0ff, as the browser reports a computed colour. */
const ACCENT = "rgb(127, 176, 255)";
/** `--accent-hover`, #a9c9ff, as the browser reports a computed colour. */
const ACCENT_HOVER = "rgb(169, 201, 255)";

for (const [name, path] of [
  ["project page", "/projects/vanoostrum/nap-time"],
  ["project not-found page", "/projects/vanoostrum/unknown"],
])
  test(`the Projects crumb on the ${name} is accent at rest and accent-hover on hover`, async ({
    page,
  }) => {
    await page.goto(path);
    const crumb = page
      .locator(".crumbs")
      .getByRole("link", { name: "Projects" });
    await expect(crumb).toHaveCSS("color", ACCENT);
    await crumb.hover();
    await expect(crumb).toHaveCSS("color", ACCENT_HOVER);
  });

test("the gallery crumbs show the link accent-hover in the Hover specimen", async ({
  page,
}) => {
  await openGalleryPage(page, "design/components/crumbs.html");
  const crumb = (specimen: string) =>
    page
      .getByRole("region", { name: `Crumbs: ${specimen}` })
      .getByRole("link", { name: "Projects" });
  await expect(crumb("Default")).toHaveCSS("color", ACCENT);
  await expect(crumb("Hover")).toHaveCSS("color", ACCENT_HOVER);
});
