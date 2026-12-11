// Open the Projects page and the Craft versions page on CONSOLE_DATA=live in
// each state, against the synthetic stub from e2e/live-stub.ts, and save each
// app screenshot next to the gallery page of that state. The stub sessions have
// no segments, so /versions shows its empty line in the default state. The
// Craft size states open only /versions, next to design/pages/craft-versions/size-*.html. Needs a built app (`pnpm build`).
// Usage: node states.mjs <evidence dir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { noPageScroll, PLATFORMS } from "../../../../tests/design/checks.ts";
import { openGalleryPage } from "../../../../tests/design/gallery.ts";
import { readAtLines } from "./page-checks.mjs";
import {
  LiveStub,
  release,
  RELEASES,
  scenario,
  session,
  startLiveApp,
  withFiles,
  withReleases,
} from "../../../../e2e/live-stub.ts";

const [evidence] = process.argv.slice(2);

const sessions = [
  session("vanoostrum/nap-time", "n1", ["NAP-1", "NAP-2"]),
  session("vanoostrum/nap-time", "n2", ["NAP-2"]),
  session("vanoostrum/craft", "c1", ["CRAFT-1"]),
  session("no-repo", "x1", []),
];
const keys = ["NAP-1", "NAP-2", "CRAFT-1"];
// Eleven synthetic releases, so the Craft size panel shows its charts.
const releases = [
  "2.0.0",
  "2.2.0",
  "2.3.0",
  "2.4.0",
  "2.5.0",
  "2.6.0",
  "2.7.0",
  "2.8.0",
  "2.8.1",
  "2.8.2",
  "2.9.0",
].map((version, i) => release(version, 1000 + 150 * i * i));
const normal = withReleases(scenario(sessions, keys), releases);
const BAD_RELEASE = `${RELEASES}v2.8.1/metrics.json`;
/** The cost panel and the Craft size panel of /versions. */
const COST = "[aria-labelledby=versions-title]";
const SIZE = "[aria-labelledby=size-title]";
const bad = [
  "vanoostrum/craft/sessions/2f9c41d0-8a7e-5b31-9c04-6d2e8f1a7b55/metadata.json",
  "vanoostrum/nap-time/sessions/a71e09b4-3c2d-5f68-8e1b-04c9d7f25a13/metadata.json",
];

// Per state: the stub answers, and per page its gallery page and the element it must show once.
const STATES = [
  {
    state: "default",
    scenario: normal,
    pages: [
      { feature: "projects", path: "/", gallery: "default", check: "table" },
      {
        feature: "craft-versions",
        path: "/versions",
        gallery: "empty",
        check: `${COST} p.note`,
      },
    ],
  },
  {
    state: "empty",
    scenario: withReleases(scenario([], []), releases),
    pages: [
      {
        feature: "projects",
        path: "/",
        gallery: "empty",
        check: "td.empty-row",
      },
      {
        feature: "craft-versions",
        path: "/versions",
        gallery: "empty",
        check: `${COST} p.note`,
      },
    ],
  },
  {
    state: "error",
    // The session listing has no prefix: only it fails.
    scenario: { ...normal, prefixStatus: { "": 403 } },
    pages: [
      {
        feature: "projects",
        path: "/",
        gallery: "error",
        check: ".notice.error",
      },
      {
        feature: "craft-versions",
        path: "/versions",
        gallery: "error",
        check: `${COST} .notice.error`,
      },
    ],
  },
  {
    state: "skipped-files",
    scenario: withFiles(normal, {
      [bad[0]]: "{",
      [bad[1]]: '{"repo": 1}',
    }),
    pages: [
      {
        feature: "projects",
        path: "/",
        gallery: "skipped-files",
        check: ".notice[role=status]",
      },
      {
        feature: "craft-versions",
        path: "/versions",
        gallery: "skipped-files",
        check: `${COST} .notice[role=status]`,
      },
    ],
  },
  // The Craft size states: only /versions shows them.
  {
    state: "size-empty",
    scenario: scenario(sessions, keys),
    pages: [sizePage("size-empty", `${SIZE} p.note`)],
  },
  {
    state: "size-error",
    scenario: { ...normal, prefixStatus: { [RELEASES]: 403 } },
    pages: [sizePage("size-error", `${SIZE} .notice.error`)],
  },
  {
    state: "size-skipped-files",
    scenario: withFiles(normal, { [BAD_RELEASE]: "{" }),
    pages: [sizePage("size-skipped-files", `${SIZE} .notice[role=status]`)],
  },
  {
    state: "size-no-tests",
    scenario: withReleases(normal, [
      release("2.8.1", 1000 + 150 * 64, {
        tests: null,
        tests_error: "pytest failed",
      }),
    ]),
    pages: [sizePage("size-no-tests", `${SIZE} polyline.line + polyline.line`)],
  },
];

/** The /versions page of a Craft size state, next to its gallery page. */
function sizePage(gallery, check) {
  return { feature: "craft-versions", path: "/versions", gallery, check };
}

const stub = new LiveStub();
await stub.start();
const browser = await chromium.launch();
const failures = [];
try {
  for (const { state, scenario: answers, pages } of STATES) {
    stub.answer(answers);
    const app = await startLiveApp(stub);
    try {
      for (const { feature, path, gallery, check } of pages) {
        const dir = join(evidence, `${feature}-${state}`);
        mkdirSync(dir, { recursive: true });
        const log = [];
        for (const { name: platform, width, height } of PLATFORMS) {
          const where = `${path} ${state} on ${platform}`;
          const tab = await browser.newPage({ viewport: { width, height } });
          const response = await tab.goto(`${app.url}${path}`);
          log.push(
            `GET ${path} (${state}, ${platform}) -> ${response.status()}`,
          );
          const main = (await tab.locator("main").innerText()).trim();
          log.push(`main text:\n${main}`);
          if ((await tab.locator(check).count()) !== 1)
            failures.push(`${where}: no ${check}`);
          failures.push(...(await readAtLines(tab, where)).failures);
          failures.push(...(await noPageScroll(tab, where)));
          await tab.screenshot({
            path: join(dir, `app_${feature}_${state}_${platform}.png`),
            fullPage: true,
          });
          await openGalleryPage(tab, `design/pages/${feature}/${gallery}.html`);
          await tab.screenshot({
            path: join(dir, `gallery_${feature}_${gallery}_${platform}.png`),
            fullPage: true,
          });
          await tab.close();
        }
        writeFileSync(join(dir, "transcript.txt"), log.join("\n") + "\n");
        console.log(`== ${feature}-${state}\n${log.join("\n")}`);
      }
    } finally {
      app.stop();
    }
  }
} finally {
  await browser.close();
  await stub.stop();
}
if (failures.length) {
  console.error(`FAIL\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`PASS: screenshots in ${evidence}`);
