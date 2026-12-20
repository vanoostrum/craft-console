// Open each page of the running app, check the Projects numbers against the
// fixture totals, check the order of the Craft versions rows, and save screenshots of the app and of the gallery page.
// Usage: CONSOLE_NOW=<ISO time> node --conditions=react-server drive.mjs <base url> <evidence dir>
// CONSOLE_NOW is the time that `console-verify launch` gave the app.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
// Node 22.18+ loads the .ts files with its built-in type stripping, and
// --conditions=react-server lets console-data.ts load server-only. The price
// table and the default plan price are data, not app logic.
import { EUR_PER_USD, PRICES } from "../../../../src/lib/prices.ts";
import { DEFAULT_MAX_PLAN_EUR } from "../../../../src/lib/console-data.ts";
import { noPageScroll, PLATFORMS } from "../../../../tests/design/checks.ts";
import { openGalleryPage } from "../../../../tests/design/gallery.ts";
import {
  NAP_TIME_MILESTONE,
  NAP_TIME_PLAN,
  NO_COST,
  NO_CRAFT_TIME,
  NO_REPOSITORY,
  NOT_A_NUMBER,
  SHADE_BY_COST,
  SHADE_BY_TIME,
  TOTAL,
  UNKNOWN_VERSION,
  foldLabel,
  openLabel,
} from "../../../../e2e/page-copy.ts";
import { readAtLines } from "./page-checks.mjs";

const [base, evidence] = process.argv.slice(2);
if (!process.env.CONSOLE_NOW) {
  console.error(
    "FAIL\n- set CONSOLE_NOW to the time the app runs with, as `console-verify drive` does",
  );
  process.exit(1);
}
const PAGES = [
  {
    feature: "projects",
    path: "/",
    gallery: "design/pages/projects/missing-data.html",
    shade: "cost",
  },
  {
    feature: "projects-time",
    path: "/?shade=time",
    gallery: "design/pages/projects/time.html",
    shade: "time",
  },
  {
    feature: "project",
    path: "/projects/vanoostrum/nap-time",
    gallery: "design/pages/project/default.html",
    project: "vanoostrum/nap-time",
    fold: true,
  },
  {
    feature: "project-time",
    path: "/projects/vanoostrum/nap-time?shade=time",
    gallery: "design/pages/project/time.html",
    project: "vanoostrum/nap-time",
  },
  {
    feature: "project-no-repository",
    path: "/projects/no-repo",
    gallery: "design/pages/project/no-repository.html",
    project: "no-repo",
  },
  {
    feature: "project-not-found",
    path: "/projects/vanoostrum/unknown",
    gallery: "design/pages/project/not-found.html",
    status: 404,
  },
  {
    feature: "craft-versions",
    path: "/versions",
    gallery: "design/pages/craft-versions/default.html",
    versions: "cost",
  },
  {
    feature: "craft-versions-time",
    path: "/versions?shade=time",
    gallery: "design/pages/craft-versions/time.html",
    versions: "time",
  },
];

const PHASES = ["plan", "spec", "design", "build", "review", "merge", "other"];

// Mirrors `monthOf` in src/lib/max-share.ts: the month of a time in Europe/Amsterdam.
const amsterdamMonth = (time) => {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(time));
  return `${p.find((x) => x.type === "year").value}-${p.find((x) => x.type === "month").value}`;
};
const NOW_MONTH = amsterdamMonth(process.env.CONSOLE_NOW);
// Mirrors `phaseOf` in src/lib/cost.ts.
const phase = (step) =>
  /^(plan|spec|design|build|review|merge)$/.test(step ?? "") ? step : "other";
// Mirror `formatEuro` and `formatDuration` in src/lib/format.ts.
const euro = (n) =>
  `€${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const duration = (seconds) => {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m}m`;
  if (m < 600)
    return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}m`;
  return `${Math.floor(m / 60)}h`;
};

/**
 * The rows the fixtures must give, worked out here from the fixture files and
 * the price table, not with the app's own functions: per row the cells, the
 * session count, and the phase bar titles by cost and by craft time. A change
 * to a rule in the src/lib/ module that a comment names needs the same change
 * here.
 */
function expectedRows() {
  const dir = "src/fixtures/sessions";
  const sessions = readdirSync(dir).map((name) =>
    JSON.parse(readFileSync(join(dir, name), "utf8")),
  );
  const known = new Map(
    JSON.parse(readFileSync("src/fixtures/tickets.json", "utf8")).map((t) => [
      t.key,
      t,
    ]),
  );
  // Mirrors `segmentCost` in src/lib/cost.ts: tokens times the price table, in euros.
  const price = (tokens, missing) => {
    let usd = 0;
    for (const [model, u] of Object.entries(tokens)) {
      const counts = [
        u.input_tokens,
        u.output_tokens,
        u.cache_creation_input_tokens,
        u.cache_read_input_tokens,
      ];
      const p = PRICES[model];
      if (!p) {
        if (counts.some(Boolean)) missing.add(model);
        continue;
      }
      const rates = [p.input, p.output, p.cacheWrite, p.cacheRead];
      usd += counts.reduce((sum, n, i) => sum + n * rates[i], 0) / 1e6;
    }
    return usd * EUR_PER_USD;
  };
  // Mirrors src/lib/brief.ts and src/lib/attribution.ts, the brief move: a
  // segment whose brief has the document id of a plan ticket's brief link
  // counts in the repository where the plan ticket's segments ran (the
  // fixtures always have them).
  const docId = (url) =>
    /\/document\/(?:.*-)?([0-9a-f]+)(?:[/?#]|$)/.exec(url)?.[1];
  const planOfBrief = new Map();
  for (const t of known.values()) {
    const link = /\[Brief: [^\]]*\]\(<?([^)>]+)>?\)/.exec(t.description ?? "");
    if (t.title.startsWith("Plan: ") && link) {
      const repos = sessions
        .filter((s) => s.segments.some((seg) => seg.ticket === t.key))
        .map((s) => s.repo);
      if (repos.length) planOfBrief.set(docId(link[1]), repos.sort()[0]);
    }
  }
  const repoOf = (s, seg) =>
    (seg.brief && planOfBrief.get(docId(seg.brief))) || s.repo;
  const blank = (repo) => ({
    repo,
    sessions: 0,
    keys: new Set(),
    cost: 0,
    month: 0,
    missing: new Set(),
    work: 0,
    wait: 0,
    timed: false,
    phaseCost: Object.fromEntries(PHASES.map((p) => [p, 0])),
    phaseWork: Object.fromEntries(PHASES.map((p) => [p, 0])),
  });
  // Mirrors `projects` in src/lib/projects.ts: one group per repository, and
  // its tickets are the known keys of its sessions.
  const groups = new Map();
  for (const s of sessions) {
    const own = groups.get(s.repo) ?? blank(s.repo);
    own.sessions += 1;
    s.tickets.filter((k) => known.has(k)).forEach((k) => own.keys.add(k));
    groups.set(s.repo, own);
  }
  for (const s of sessions) {
    for (const seg of s.segments) {
      const g = groups.get(repoOf(s, seg));
      let c = price(seg.tokens, g.missing);
      for (const sub of seg.subagents) c += price(sub.tokens, g.missing);
      g.cost += c;
      g.phaseCost[phase(seg.step)] += c;
      // Mirrors `segmentMonth` in src/lib/max-share.ts.
      if (
        amsterdamMonth(seg.ended_at ?? seg.started_at ?? s.uploaded_at) ===
        NOW_MONTH
      )
        g.month += c;
      if ("work_seconds" in seg || "wait_seconds" in seg) g.timed = true;
      g.work += seg.work_seconds ?? 0;
      g.wait += seg.wait_seconds ?? 0;
      g.phaseWork[phase(seg.step)] += seg.work_seconds ?? 0;
    }
  }
  // Mirrors the project name in src/lib/projects.ts: the Linear project of
  // most of its tickets, else the repository.
  const nameOf = (g) => {
    if (g.repo === "no-repo") return NO_REPOSITORY;
    const counts = new Map();
    for (const k of g.keys) {
      const project = known.get(k).project;
      if (project) counts.set(project, (counts.get(project) ?? 0) + 1);
    }
    const top = Math.max(0, ...counts.values());
    return (
      [...counts]
        .filter(([, n]) => n === top)
        .map(([p]) => p)
        .sort()[0] ?? g.repo
    );
  };
  // Mirrors the row order in src/lib/projects.ts: by cost, then name, then
  // repository, with No repository last.
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const all = [...groups.values()];
  const ordered = [
    ...all
      .filter((g) => g.repo !== "no-repo")
      .sort(
        (a, b) =>
          b.cost - a.cost || cmp(nameOf(a), nameOf(b)) || cmp(a.repo, b.repo),
      ),
    ...all.filter((g) => g.repo === "no-repo"),
  ];
  const monthTotal = ordered.reduce((sum, g) => sum + g.month, 0);
  // Mirrors the phase bar title in src/lib/phase-mix.ts.
  const title = (values, empty) => {
    const total = PHASES.reduce((sum, p) => sum + values[p], 0);
    if (!(total > 0)) return empty;
    return PHASES.filter((p) => values[p] > 0)
      .map((p) => `${p} ${Math.round((100 * values[p]) / total)}%`)
      .join(", ");
  };
  return ordered.map((g) => {
    const t = g.keys.size;
    const name = nameOf(g);
    return {
      cells: [
        g.repo === "no-repo" ? name : name + g.repo,
        String(t),
        euro(g.cost) + (g.missing.size ? " *" : ""),
        t ? euro(g.cost / t) : "—",
        g.timed ? duration(g.work) : "—",
        g.timed && t ? duration(g.work / t) : "—",
        g.timed ? duration(g.wait) : "—",
        // Mirrors `maxShare` in src/lib/max-share.ts, at the default plan price.
        monthTotal > 0 && g.month > 0
          ? `≈ €${Math.round((DEFAULT_MAX_PLAN_EUR * g.month) / monthTotal)}`
          : "—",
        "",
      ],
      repo: g.repo,
      sessions: String(g.sessions),
      cost: title(g.phaseCost, NO_COST),
      time: title(g.phaseWork, NO_CRAFT_TIME),
    };
  });
}

const EXPECTED = expectedRows();
const failures = [];

/** The page answers its status, and shows no sideways scroll and no "Read at" line. */
async function checkCommon(tab, page, platform, log) {
  const where = `${page.path} on ${platform}`;
  const response = await tab.goto(base + page.path);
  log.push(`GET ${page.path} (${platform}) -> ${response.status()}`);
  if (response.status() !== (page.status ?? 200))
    failures.push(`${page.path} answered ${response.status()}`);
  const current = await tab
    .locator('nav[aria-label="Main"] [aria-current="page"]')
    .allTextContents();
  log.push(`current tab: ${JSON.stringify(current)}`);
  const h1 = await tab.locator("h1").innerText();
  log.push(`heading: ${JSON.stringify(h1)}`);
  const scroll = await noPageScroll(tab, where);
  log.push(
    `page-wide horizontal scroll: ${scroll.length ? scroll[0] : "none"}`,
  );
  failures.push(...scroll);
  const readAt = await readAtLines(tab, where);
  log.push(`"Read at" lines: ${readAt.count}`);
  failures.push(...readAt.failures);
}

/** The current "Shade by" link is the one of `shade`: `€ cost` or `craft time`. */
async function checkShadeLink(tab, page, shade, log) {
  const current = await tab
    .locator('[aria-labelledby="shade-label"] [aria-current="true"]')
    .allTextContents();
  log.push(`Shade by current: ${JSON.stringify(current)}`);
  const want = shade === "cost" ? SHADE_BY_COST : SHADE_BY_TIME;
  if (JSON.stringify(current) !== JSON.stringify([want]))
    failures.push(`${page.path} has the wrong Shade by link current`);
}

/** Craft versions: newest first, Unknown version last and unshaded, no NaN; and the six Craft size charts. */
async function checkVersions(tab, page, platform, log) {
  const rows = await tab.locator("table.grid tbody tr").evaluateAll((trs) =>
    trs.map((tr) =>
      [...tr.querySelectorAll("td")].map((td) => {
        const text = td.innerText.replace(/\s+/g, " ").trim();
        const shade = [...td.classList].find((c) => /^c[1-5]$/.test(c));
        return shade ? `${text} [${shade}]` : text;
      }),
    ),
  );
  log.push(`version rows:\n${rows.map((r) => r.join(" | ")).join("\n")}`);
  const names = rows.map((r) => r[0]);
  const known = names.filter((n) => n !== UNKNOWN_VERSION);
  const parse = (v) => v.split(".").map(Number);
  const sorted = [...known].sort((a, b) => {
    const [x, y] = [parse(a), parse(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  });
  const want = names.includes(UNKNOWN_VERSION)
    ? [...sorted, UNKNOWN_VERSION]
    : sorted;
  if (
    known.length === 0 ||
    !known.every((v) => /^\d+\.\d+\.\d+$/.test(v)) ||
    JSON.stringify(names) !== JSON.stringify(want)
  )
    failures.push(
      `${page.path} versions are not newest first with Unknown version last on ${platform}`,
    );
  const unknownShaded = rows
    .filter((r) => r[0] === UNKNOWN_VERSION)
    .some((r) => r.some((cell) => / \[c[1-5]\]$/.test(cell)));
  if (unknownShaded)
    failures.push(`${page.path} shades the Unknown version row`);
  if ((await tab.locator("main").innerText()).includes(NOT_A_NUMBER))
    failures.push(`${page.path} shows NaN on ${platform}`);
  await checkShadeLink(tab, page, page.versions, log);
  const notes = await tab.locator("p.note").allTextContents();
  log.push(`notes: ${JSON.stringify(notes)}`);
  const charts = await tab
    .locator("[aria-labelledby=size-title] figure.chart")
    .evaluateAll((figures) =>
      figures.map((figure) =>
        [...figure.querySelectorAll(".chart-title, .series li, .x-axis span")]
          .map((el) => el.textContent.trim())
          .join(" | "),
      ),
    );
  log.push(`Craft size charts:\n${charts.join("\n")}`);
  if (charts.length !== 6)
    failures.push(
      `${page.path} shows ${charts.length} Craft size charts, not 6, on ${platform}`,
    );
}

/** Projects: the rows equal the fixture totals, and each name links to its project page. */
async function checkProjectRows(tab, page, platform, log) {
  const rows = await tab.locator("tbody tr").evaluateAll((trs) =>
    trs.map((tr) => ({
      cells: [...tr.querySelectorAll("td")].map((td) => td.textContent.trim()),
      sessions: tr.getAttribute("data-sessions"),
      title: tr.querySelector(".mix")?.getAttribute("title"),
    })),
  );
  const expected = EXPECTED.map((row) => ({
    cells: row.cells,
    sessions: row.sessions,
    title: row[page.shade],
  }));
  log.push(
    `rows: ${JSON.stringify(rows)}`,
    `fixture totals: ${JSON.stringify(expected)}`,
  );
  if (JSON.stringify(rows) !== JSON.stringify(expected))
    failures.push(
      `${page.path} rows differ from the fixture totals on ${platform}`,
    );
  await checkShadeLink(tab, page, page.shade, log);
  // Each project name links to its project page, with the shade choice.
  const links = await tab
    .locator("tbody td.name a")
    .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  const wantLinks = EXPECTED.map(
    (row) =>
      `/projects/${row.repo}` + (page.shade === "time" ? "?shade=time" : ""),
  );
  log.push(`project links: ${JSON.stringify(links)}`);
  if (JSON.stringify(links) !== JSON.stringify(wantLinks))
    failures.push(`${page.path} project links differ on ${platform}`);
  if (platform === "desktop") await checkFirstProjectLink(tab, page, log);
  const notes = await tab.locator("p.note").allTextContents();
  log.push(`notes: ${JSON.stringify(notes)}`);
}

/** A click on the first project name opens the page of that project. */
async function checkFirstProjectLink(tab, page, log) {
  const first = tab.locator("tbody td.name a").first();
  const href = await first.getAttribute("href");
  await first.click();
  await tab.waitForURL((url) => url.pathname + url.search === href);
  const heading = await tab.locator("h1").innerText();
  log.push(
    `click ${JSON.stringify(href)} -> heading ${JSON.stringify(heading)}`,
  );
  const [top] = EXPECTED;
  if (!heading.startsWith(top.cells[0].replace(top.repo, "")))
    failures.push(`${page.path} first project link opens the wrong page`);
  await tab.goto(base + page.path);
}

/**
 * The rows that folding `name` hides, counted from the grid: the rows after
 * its row up to the next `tr.group` or `tr.total`, and for a milestone also up
 * to the next `tr.milestone` (the classes of src/app/projects/grid.tsx).
 */
const rowsUnder = (tab, name) =>
  tab.locator("tbody tr").evaluateAll((trs, label) => {
    const at = trs.findIndex(
      (tr) =>
        tr.querySelector("button.fold")?.getAttribute("aria-label") === label,
    );
    if (at < 0) return -1;
    const stops = trs[at].classList.contains("milestone")
      ? ["group", "total", "milestone"]
      : ["group", "total"];
    const end = trs.findIndex(
      (tr, i) => i > at && stops.some((c) => tr.classList.contains(c)),
    );
    return (end < 0 ? trs.length : end) - at - 1;
  }, foldLabel(name));

/** Fold a milestone, fold its plan, open the plan: the milestone stays folded. */
async function checkFold(tab, page, log) {
  const state = async (step) => {
    const visible = await tab.locator("tbody tr:visible").count();
    const expanded = await tab
      .locator("tbody button.fold")
      .evaluateAll((bs) =>
        bs.map(
          (b) =>
            `${b.getAttribute("aria-label")}=${b.getAttribute("aria-expanded")}`,
        ),
      );
    const total = await tab.locator("tr.total td").nth(8).innerText();
    log.push(
      `fold: ${step}: visible rows ${visible}, Total ${total}, buttons ${JSON.stringify(expanded)}`,
    );
    return { visible, total, expanded };
  };
  const click = (name) =>
    tab.getByRole("button", { name, exact: true }).click();
  const start = await state("on load");
  const milestoneRows = await rowsUnder(tab, NAP_TIME_MILESTONE);
  const planRows = await rowsUnder(tab, NAP_TIME_PLAN);
  log.push(
    `fold: rows under ${NAP_TIME_MILESTONE}: ${milestoneRows}, rows under ${NAP_TIME_PLAN}: ${planRows}`,
  );
  await click(foldLabel(NAP_TIME_MILESTONE));
  const one = await state(`after ${foldLabel(NAP_TIME_MILESTONE)}`);
  await click(foldLabel(NAP_TIME_PLAN));
  const two = await state(`after ${foldLabel(NAP_TIME_PLAN)}`);
  await click(openLabel(NAP_TIME_PLAN));
  const three = await state(`after ${openLabel(NAP_TIME_PLAN)}`);
  await tab.reload();
  const four = await state("after reload");
  const ok =
    milestoneRows > 0 &&
    planRows > milestoneRows &&
    start.expanded.every((e) => e.endsWith("=true")) &&
    one.visible === start.visible - milestoneRows &&
    two.visible === start.visible - planRows &&
    three.visible === one.visible &&
    three.expanded.includes(`${openLabel(NAP_TIME_MILESTONE)}=false`) &&
    four.visible === start.visible &&
    four.expanded.every((e) => e.endsWith("=true")) &&
    [one, two, three, four].every((s) => s.total === start.total);
  if (!ok) failures.push(`${page.path} folding does not behave as specified`);
}

// The grouping order of the nap-time grid: each row's key, or the first word of its name.
const NAP_TIME_ORDER = [
  "Plan:",
  "NAP-100",
  "NAP-107",
  "NAP-108",
  "Sample",
  "NAP-104",
  "NAP-105",
  "NAP-106",
  "Sample",
  "NAP-101",
  "NAP-102",
  "NAP-103",
  "Plan:",
  "NAP-109",
  "NAP-110",
  "Single",
  "NAP-111",
  "NAP-112",
  "No",
  TOTAL,
];

/** A project page: its Total and tiles equal its overview row, and its rows are in grouping order. */
async function checkProjectPage(tab, page, platform, log) {
  const rows = await tab
    .locator("tbody tr")
    .evaluateAll((trs) =>
      trs.map((tr) =>
        [...tr.querySelectorAll("td")].map((td) =>
          td.innerText.replace(/\s+/g, " ").trim(),
        ),
      ),
    );
  log.push(`grid rows: ${JSON.stringify(rows.map((r) => r[0]))}`);
  const tiles = await tab.locator(".tile .v").allTextContents();
  log.push(`tiles: ${JSON.stringify(tiles)}`);
  const row = EXPECTED.find((r) => r.repo === page.project);
  const total = rows.at(-1);
  const want = [row.cells[2].replace(" *", ""), row.cells[4], row.cells[6]];
  log.push(
    `Total: ${JSON.stringify(total.slice(8))}, overview row: ${JSON.stringify(want)}`,
  );
  if (
    total[0] !== TOTAL ||
    JSON.stringify(total.slice(8)) !== JSON.stringify(want)
  )
    failures.push(
      `${page.path} Total differs from its overview row on ${platform}`,
    );
  const wantTiles = [row.cells[2], row.cells[4], row.cells[6], row.cells[7]];
  if (JSON.stringify(tiles) !== JSON.stringify(wantTiles))
    failures.push(
      `${page.path} tiles differ from its overview row on ${platform}`,
    );
  if (page.project === "vanoostrum/nap-time") {
    const order = rows.map(
      (r) => /^[A-Z]+-\d+/.exec(r[0])?.[0] ?? r[0].split(" ")[0],
    );
    if (JSON.stringify(order) !== JSON.stringify(NAP_TIME_ORDER))
      failures.push(
        `${page.path} rows are not in the grouping order on ${platform}`,
      );
  }
}

/** The app screenshot, then the gallery page's screenshot, in the feature's folder. */
async function saveScreenshots(tab, page, platform, dir) {
  await tab.screenshot({
    path: join(dir, `app_${page.feature}_${platform}.png`),
    fullPage: true,
  });
  await openGalleryPage(tab, page.gallery);
  await tab.screenshot({
    path: join(dir, `gallery_${page.feature}_${platform}.png`),
    fullPage: true,
  });
}

const browser = await chromium.launch();
try {
  for (const page of PAGES) {
    const dir = join(evidence, page.feature);
    mkdirSync(dir, { recursive: true });
    const log = [];
    for (const { name: platform, width, height } of PLATFORMS) {
      const tab = await browser.newPage({ viewport: { width, height } });
      await checkCommon(tab, page, platform, log);
      if (page.versions) await checkVersions(tab, page, platform, log);
      if (page.shade) await checkProjectRows(tab, page, platform, log);
      if (page.fold && platform === "desktop") await checkFold(tab, page, log);
      if (page.project) await checkProjectPage(tab, page, platform, log);
      await saveScreenshots(tab, page, platform, dir);
      await tab.close();
    }
    writeFileSync(join(dir, "transcript.txt"), log.join("\n") + "\n");
    console.log(`== ${page.feature}\n${log.join("\n")}`);
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(`FAIL\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`PASS: screenshots in ${evidence}`);
