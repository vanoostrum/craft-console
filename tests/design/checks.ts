// The design checks of gallery stage 2: WCAG AA contrast, visible elements,
// no sideways page scroll, the keyboard focus outline, and at most one primary
// action that stands out.
// Each check returns its failures, one line each, so a test can assert that a
// good page has none and that a broken page fails with the right message.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { z } from "zod";

export type Platform = { name: "desktop" | "mobile"; width: number; height: number };

/** The platforms in `design/README.md`. */
export const PLATFORMS: Platform[] = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

/** Below this width the grid scrolls inside its panel. */
const PHONE_MAX = 600;

/**
 * The code that the checks run in the browser. A `page.evaluate` callback is
 * serialized, so it cannot call the functions of this module: a check gets
 * the kit with `page.evaluateHandle(inPageKit)` and passes the handle in.
 */
function inPageKit() {
  type Rgba = [number, number, number, number];
  const parse = (c: string): Rgba => {
    const n = c.match(/[\d.]+/g)!.map(Number);
    return [n[0], n[1], n[2], n[3] ?? 1];
  };
  const over = (top: Rgba, bottom: Rgba): Rgba => {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1) as Rgba;
  };
  /** The solid colour behind an element: its ancestors' backgrounds over white. */
  const behind = (el: Element | null): Rgba => {
    const layers: Rgba[] = [];
    for (let up = el; up; up = up.parentElement)
      layers.push(parse(getComputedStyle(up).backgroundColor));
    return layers.reverse().reduce((acc, layer) => over(layer, acc), [255, 255, 255, 1] as Rgba);
  };
  const lum = (c: Rgba) => {
    const [r, g, b] = c.slice(0, 3).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: Rgba, b: Rgba) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  };
  const hex = (c: Rgba) =>
    "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  /**
   * An element in a failure line: `tag#id.classes "text"`, with the text cut
   * to 40 characters. An element with no text shows its `aria-label`.
   */
  const describe = (el: Element) => {
    const id = el.id ? `#${el.id}` : "";
    const cls = [...el.classList].map((c) => `.${c}`).join("");
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ");
    const shown = (text || el.getAttribute("aria-label")?.trim() || "").slice(0, 40);
    return `${el.tagName.toLowerCase()}${id}${cls}${shown ? ` "${shown}"` : ""}`;
  };
  /** The page's accent colour: `var(--accent)` as the background of one probe. */
  const accent = () => {
    const probe = document.createElement("div");
    probe.style.background = "var(--accent)";
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  };
  /** Not under a `hidden` attribute, and a box larger than 0×0. */
  const shown = (el: Element) => {
    if (el.closest("[hidden]")) return false;
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0;
  };
  return { parse, over, behind, ratio, hex, describe, accent, shown };
}

const ContrastData = z.object({
  fgColor: z.string(),
  bgColor: z.string(),
  contrastRatio: z.number(),
  expectedContrastRatio: z.string(),
});

type AxeNode = Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"][number]["nodes"][number];

/** A contrast violation, with axe's ratio and colours. */
function violationLine(node: AxeNode): string {
  const selector = node.target.join(" ");
  const parsed = ContrastData.safeParse(node.any[0]?.data);
  if (!parsed.success) return `${selector}: contrast fails, and axe gave no contrast data for it`;
  const data = parsed.data;
  return (
    `${selector}: contrast ${data.contrastRatio}:1 ` +
    `(${data.fgColor} on ${data.bgColor}), needs ${data.expectedContrastRatio}`
  );
}

/**
 * The skip rule for a node that axe cannot judge: (a) at the phone width,
 * inside a `.panel` that scrolls sideways, and (b) the "·" cell `td.empty`.
 */
async function skipsIncomplete(page: Page, selector: string, phone: boolean): Promise<boolean> {
  return page.evaluate(
    ({ selector, phone }) => {
      const el = document.querySelector(selector);
      if (!el) return false;
      if (el.matches("td.empty")) return true;
      const panel = el.closest(".panel");
      return phone && !!panel && panel.scrollWidth > panel.clientWidth;
    },
    { selector, phone },
  );
}

/**
 * Axe `color-contrast` at WCAG 2 AA. A violation fails. An incomplete result
 * fails too, unless `skipsIncomplete` skips it.
 */
export async function contrast(page: Page, where: string): Promise<string[]> {
  const width = page.viewportSize()!.width;
  const at = `${where} at ${width}px`;
  const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  const failures = results.violations
    .flatMap((v) => v.nodes)
    .map((node) => `${at}: ${violationLine(node)}`);
  for (const node of results.incomplete.flatMap((v) => v.nodes)) {
    const selector = node.target.join(" ");
    if (await skipsIncomplete(page, selector, width <= PHONE_MAX)) continue;
    const reason = node.any[0]?.message ?? "axe cannot judge the contrast";
    failures.push(`${at}: ${selector}: contrast not judged: ${reason}`);
  }
  return failures;
}

/** The page as a whole must not scroll sideways. */
export async function noPageScroll(page: Page, where: string): Promise<string[]> {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  return scroll > client
    ? [`${where} at ${client}px: the page scrolls sideways: scrollWidth ${scroll}px > ${client}px`]
    : [];
}

/**
 * Every element with text, and every link and button, is visible: a box
 * larger than 0×0, not `visibility: hidden`, not opacity 0, and not cut by an
 * ancestor with `overflow: hidden` or `clip`. Elements under a `hidden`
 * attribute are not checked, and neither are the options of a dropdown: a
 * closed dropdown gives them no box in any browser.
 */
export async function visibility(page: Page, where: string): Promise<string[]> {
  const width = page.viewportSize()!.width;
  const kit = await page.evaluateHandle(inPageKit);
  const found = await page.evaluate((kit) => {
    const NOT_SHOWN = ["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "OPTION"];
    const hasText = (el: Element) =>
      [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== "",
      );
    /** Which elements are checked: links, buttons, and text, not under `[hidden]` and not a dropdown option. */
    const isChecked = (el: Element) =>
      !NOT_SHOWN.includes(el.tagName) &&
      (el.matches("a, button") || hasText(el)) &&
      !el.closest("[hidden]");
    const boxProblem = (el: Element) => {
      const box = el.getBoundingClientRect();
      return box.width <= 0 || box.height <= 0 ? `box ${box.width}×${box.height}` : null;
    };
    const visibilityProblem = (el: Element) =>
      getComputedStyle(el).visibility === "hidden" ? "visibility hidden" : null;
    const round = (r: DOMRect) =>
      `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`;
    /** Whether `up` clips its content, and `box` reaches more than 1px past its edge. */
    const cuts = (up: Element, box: DOMRect) => {
      const s = getComputedStyle(up);
      if (!/hidden|clip/.test(`${s.overflowX} ${s.overflowY}`)) return false;
      const clip = up.getBoundingClientRect();
      return (
        box.left < clip.left - 1 ||
        box.top < clip.top - 1 ||
        box.right > clip.right + 1 ||
        box.bottom > clip.bottom + 1
      );
    };
    /** The ancestor walk: opacity 0 on the element or an ancestor, or a cut by an ancestor. */
    const ancestorProblem = (el: Element) => {
      const box = el.getBoundingClientRect();
      for (let up: Element | null = el; up; up = up.parentElement) {
        if (Number(getComputedStyle(up).opacity) === 0) return `opacity 0 on ${kit.describe(up)}`;
        if (up !== el && cuts(up, box))
          return `cut by ${kit.describe(up)}: box ${round(box)} outside ${round(up.getBoundingClientRect())}`;
      }
      return null;
    };
    return [...document.body.querySelectorAll("*")].filter(isChecked).flatMap((el) => {
      const problem = boxProblem(el) ?? visibilityProblem(el) ?? ancestorProblem(el);
      return problem ? [`${kit.describe(el)}: ${problem}`] : [];
    });
  }, kit);
  await kit.dispose();
  return found.map((f) => `${where} at ${width}px: ${f}`);
}

/**
 * At most one `.primary`. When there is one, its fill has at least 3:1 against
 * the background behind it, its label at least 4.5:1 against its fill, and no
 * other visible element has the accent colour as its background.
 */
export async function onePrimary(page: Page, where: string): Promise<string[]> {
  const width = page.viewportSize()!.width;
  const kit = await page.evaluateHandle(inPageKit);
  const found = await page.evaluate((kit) => {
    /** The fill against the background behind it, and the label against the fill. */
    const ratioFailures = (primary: Element, label: string) => {
      const fill = kit.behind(primary);
      const back = kit.behind(primary.parentElement);
      const text = kit.over(kit.parse(getComputedStyle(primary).color), fill);
      const out: string[] = [];
      const fillRatio = kit.ratio(fill, back);
      if (fillRatio < 3)
        out.push(`${label}: fill ${kit.hex(fill)} on ${kit.hex(back)} is ${fillRatio}:1, needs 3:1`);
      const textRatio = kit.ratio(text, fill);
      if (textRatio < 4.5)
        out.push(`${label}: label ${kit.hex(text)} on ${kit.hex(fill)} is ${textRatio}:1, needs 4.5:1`);
      return out;
    };
    /** Each other visible element with the accent as its background. */
    const accentFailures = (primary: Element, label: string) => {
      const accent = kit.accent();
      return [...document.body.querySelectorAll("*")]
        .filter((el) => el !== primary && !primary.contains(el) && kit.shown(el))
        .filter((el) => getComputedStyle(el).backgroundColor === accent)
        .map(
          (el) =>
            `${label} does not stand out: ${kit.describe(el)} has the accent ${accent} as its background too`,
        );
    };
    const primaries = [...document.querySelectorAll(".primary")].filter(
      (el) => !el.closest("[hidden]"),
    );
    if (primaries.length > 1)
      return [
        `${primaries.length} primary actions: ${primaries.map((p) => `"${p.textContent!.trim()}"`).join(", ")}`,
      ];
    if (primaries.length === 0) return [];
    const primary = primaries[0];
    const label = `.primary "${primary.textContent!.trim()}"`;
    return [...ratioFailures(primary, label), ...accentFailures(primary, label)];
  }, kit);
  await kit.dispose();
  return found.map((f) => `${where} at ${width}px: ${f}`);
}

/**
 * The most Tab presses of one walk. It is far more than the Tab stops of any
 * gallery page or route, and it ends the walk on a page that keeps adding
 * stops, so the check cannot hang.
 */
const MAX_TAB_PRESSES = 500;

/**
 * The focus outline of design/components/links.html, primary-action.html, and
 * shade-switch.html. Tab walks the page from the top. Each focused link and
 * button shows a solid 2px outline in the accent colour, with an offset of
 * 2px (-2px inside `.toggle`) and a radius of 2px. Other Tab stops, such as a
 * `.panel` that scrolls sideways, are not judged. Each visible link and
 * button that Tab never reaches fails. The walk ends with no focus, so a
 * check that runs after it reads the page at rest.
 */
export async function focusOutline(page: Page, where: string): Promise<string[]> {
  const width = page.viewportSize()!.width;
  const kit = await page.evaluateHandle(inPageKit);
  const seen = await page.evaluateHandle(() => new Set<Element>());
  // Focus on the body moves the start of the Tab order to the top of the
  // page, also after a click elsewhere.
  await page.evaluate(() => {
    document.body.tabIndex = -1;
    document.body.focus();
    document.body.removeAttribute("tabindex");
  });
  const failures: string[] = [];
  for (let press = 0; press < MAX_TAB_PRESSES; press++) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(
      ([kit, seen]) => {
        const el = document.activeElement;
        if (!el || el === document.body || seen.has(el)) return null;
        seen.add(el);
        if (!el.matches("a, button")) return [];
        const s = getComputedStyle(el);
        const name = kit.describe(el);
        const accent = kit.accent();
        const out: string[] = [];
        const outline = `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`;
        if (outline !== `solid 2px ${accent}`)
          out.push(`${name}: outline ${outline}, needs solid 2px ${accent}`);
        const offset = el.closest(".toggle") ? "-2px" : "2px";
        if (s.outlineOffset !== offset)
          out.push(`${name}: outline offset ${s.outlineOffset}, needs ${offset}`);
        if (s.borderTopLeftRadius !== "2px")
          out.push(`${name}: radius ${s.borderTopLeftRadius}, needs 2px`);
        return out;
      },
      [kit, seen] as const,
    );
    if (stop === null) break;
    failures.push(...stop);
  }
  failures.push(
    ...(await page.evaluate(
      ([kit, seen]) =>
        [...document.querySelectorAll("a, button")]
          .filter((el) => kit.shown(el) && !seen.has(el))
          .map((el) => `${kit.describe(el)}: never reached by Tab`),
      [kit, seen] as const,
    )),
  );
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  await kit.dispose();
  await seen.dispose();
  return failures.map((f) => `${where} at ${width}px: ${f}`);
}

/**
 * Every check that runs on every page: contrast, visibility, page scroll, and
 * the focus outline. The focus outline runs last, after the checks that read
 * the page at rest.
 */
export async function pageChecks(page: Page, where: string): Promise<string[]> {
  return [
    ...(await contrast(page, where)),
    ...(await visibility(page, where)),
    ...(await noPageScroll(page, where)),
    ...(await focusOutline(page, where)),
  ];
}

/** The checks of a screen of the app, or a gallery page of one: `pageChecks` and `onePrimary`. */
export async function screenChecks(page: Page, where: string): Promise<string[]> {
  return [...(await pageChecks(page, where)), ...(await onePrimary(page, where))];
}
