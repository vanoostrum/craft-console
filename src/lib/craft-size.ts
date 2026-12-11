import { change, type Change } from "./change";
import { parseCraftVersion } from "./craft-versions";
import type { ReleaseMetrics } from "./release-metrics";

/** One line of a chart: a value per release, null for no value, and the change line at each release. */
export type SizeSeries = {
  name: string;
  values: (number | null)[];
  changes: Change[];
};

/** One chart of the Craft size panel. `top` is the round top value of its y-axis. */
export type SizeChart = { title: string; top: number; series: SizeSeries[] };

export type CraftSize = {
  /** The versions of the readable releases, oldest first: one point each. */
  versions: string[];
  /** The six charts, in the panel's order. Skill words is left out when no release has a skill. */
  charts: SizeChart[];
  /** The skills of the dropdown, in its order. */
  skills: string[];
  /** The charted skill: the asked one when the dropdown lists it, else the first; null when there is none. */
  skill: string | null;
  /** Whether some release has no test count. */
  missingTests: boolean;
};

type Field = (release: ReleaseMetrics) => number | null;

/** The charts before Skill words: title, then each series as name and field. */
const CHARTS: [string, [string, Field][]][] = [
  [
    "Words",
    [
      ["skill text", (r) => r.categories.skill_text.words],
      ["docs", (r) => r.categories.docs.words],
    ],
  ],
  [
    "Lines of code",
    [
      ["python", (r) => r.categories.python.lines],
      ["python tests", (r) => r.categories.python_tests.lines],
      ["bash", (r) => r.categories.bash.lines],
    ],
  ],
  ["Tests", [["tests", (r) => r.tests]]],
  ["Total lines", [["all files", (r) => r.total.lines]]],
  ["Total words", [["all files", (r) => r.total.words]]],
];

/** The leading digits of a round top value, times a power of 10. */
const ROUND = [1, 2, 3, 4, 5, 6, 8, 10];

/** The smallest round value at or above `max`, a count, such as 20,000 for 19,400; 1 for no value above 0. */
export function roundTop(max: number): number {
  if (!(max > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  return power * ROUND.find((step) => step * power >= max)!;
}

const oldestFirst = (a: ReleaseMetrics, b: ReleaseMetrics) => {
  const [x, y] = [parseCraftVersion(a.version)!, parseCraftVersion(b.version)!];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

function series(
  name: string,
  values: (number | null)[],
  versions: string[],
): SizeSeries {
  const changes = values.map((value, i) =>
    change(
      value,
      versions
        .slice(0, i)
        .map((version, j) => ({ value: values[j], version }))
        .reverse(),
    ),
  );
  return { name, values, changes };
}

function chart(title: string, lines: SizeSeries[]): SizeChart {
  const max = Math.max(0, ...lines.flatMap((s) => s.values.map((v) => v ?? 0)));
  return { title, top: roundTop(max), series: lines };
}

/** First the skills of the newest release, by their words there, most first; then the other skills by name. */
function skillOrder(releases: readonly ReleaseMetrics[]): string[] {
  const newest = Object.entries(releases.at(-1)?.skills ?? {})
    .sort(([a, x], [b, y]) => y.words - x.words || a.localeCompare(b))
    .map(([name]) => name);
  const rest = new Set(releases.flatMap((r) => Object.keys(r.skills)));
  for (const name of newest) rest.delete(name);
  return [...newest, ...[...rest].sort()];
}

/**
 * The Craft size panel of the readable releases: one point per release in
 * version order, and the words of `asked` in the Skill words chart.
 */
export function craftSize(
  readable: readonly ReleaseMetrics[],
  asked: string | undefined,
): CraftSize {
  const releases = [...readable].sort(oldestFirst);
  const versions = releases.map((r) => r.version);
  const charts = CHARTS.map(([title, fields]) =>
    chart(
      title,
      fields.map(([name, field]) =>
        series(name, releases.map(field), versions),
      ),
    ),
  );
  const skills = skillOrder(releases);
  const skill =
    asked !== undefined && skills.includes(asked) ? asked : (skills[0] ?? null);
  if (skill !== null)
    charts.push(
      chart("Skill words", [
        series(
          skill,
          releases.map((r) => r.skills[skill]?.words ?? null),
          versions,
        ),
      ]),
    );
  return {
    versions,
    charts,
    skills,
    skill,
    missingTests: releases.some((r) => r.tests === null),
  };
}
