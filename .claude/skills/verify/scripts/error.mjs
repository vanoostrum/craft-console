// Open the error page on an app whose CONSOLE_MAX_PLAN_EUR is wrong, check its
// status, its copy, and that it does not show the setting value, and save each
// app screenshot next to design/pages/error/default.html, with a gallery
// screenshot of design/pages/error/no-id.html, which no request reaches.
// Needs a built app (`pnpm build`).
// Usage: node error.mjs <evidence dir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { noPageScroll, PLATFORMS } from "../../../../tests/design/checks.ts";
import { openGalleryPage } from "../../../../tests/design/gallery.ts";
import { ERROR_MARKER, startErrorApp } from "../../../../e2e/app-server.ts";

const [evidence] = process.argv.slice(2);
const dir = join(evidence, "error");
mkdirSync(dir, { recursive: true });

const HEADING =
  "Something went wrong / the Console hit an error it did not expect";
const NOTICE =
  /^The page could not load\. Try again\. If the error stays, check the Console's settings and its server log\. Error id: (\S+)\.$/;

const app = await startErrorApp();
const browser = await chromium.launch();
const failures = [];
const log = [];
try {
  for (const { name: platform, width, height } of PLATFORMS) {
    const where = `/ on ${platform}`;
    const tab = await browser.newPage({ viewport: { width, height } });
    const response = await tab.goto(`${app.url}/`);
    log.push(`GET / (error app, ${platform}) -> ${response.status()}`);
    if (response.status() !== 500)
      failures.push(`${where}: status ${response.status()}, needs 500`);
    const notice = tab.locator("main .notice.error");
    await notice.waitFor();
    const title = await tab.evaluate(() => document.title);
    const heading = (await tab.locator("main h1").innerText()).trim();
    const noticeText = (await notice.innerText()).trim();
    log.push(
      `title: ${title}`,
      `main text:\n${await tab.locator("main").innerText()}`,
    );
    if (title !== "Error · Craft Console")
      failures.push(`${where}: title "${title}"`);
    if (heading.replace(/\s+/g, " ") !== HEADING)
      failures.push(`${where}: heading "${heading}"`);
    const id = NOTICE.exec(noticeText)?.[1];
    if (!id) failures.push(`${where}: notice "${noticeText}"`);
    else if (!app.log().includes(`digest: '${id}'`))
      failures.push(`${where}: error id ${id} is not in the server log`);
    if ((await tab.content()).includes(ERROR_MARKER))
      failures.push(`${where}: the page shows the setting value`);
    failures.push(...(await noPageScroll(tab, where)));
    await tab.screenshot({
      path: join(dir, `app_error_${platform}.png`),
      fullPage: true,
    });
    await openGalleryPage(tab, "design/pages/error/default.html");
    await tab.screenshot({
      path: join(dir, `gallery_error_${platform}.png`),
      fullPage: true,
    });
    await openGalleryPage(tab, "design/pages/error/no-id.html");
    await tab.screenshot({
      path: join(dir, `gallery_error-no-id_${platform}.png`),
      fullPage: true,
    });
    await tab.close();
  }
} finally {
  await browser.close();
  app.stop();
}
writeFileSync(join(dir, "transcript.txt"), log.join("\n") + "\n");
console.log(`== error\n${log.join("\n")}`);
if (failures.length) {
  console.error(`FAIL\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`PASS: screenshots in ${dir}`);
