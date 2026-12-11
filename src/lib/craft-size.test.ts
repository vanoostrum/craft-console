import { describe, expect, it } from "vitest";
import { craftSize, roundTop } from "./craft-size";
import { release } from "./test-builders";

const titles = (size: ReturnType<typeof craftSize>) =>
  size.charts.map((c) => c.title);
const chartOf = (size: ReturnType<typeof craftSize>, title: string) =>
  size.charts.find((c) => c.title === title)!;

describe("craftSize", () => {
  it("puts the releases in version order, so 2.10.0 comes after 2.9.2", () => {
    const size = craftSize(
      [
        release("2.10.0"),
        release("2.9.2"),
        release("1.12.0"),
        release("2.9.10"),
      ],
      undefined,
    );
    expect(size.versions).toEqual(["1.12.0", "2.9.2", "2.9.10", "2.10.0"]);
  });

  it("charts each series from its field, in the panel's order", () => {
    const one = release("2.0.0", { rules: 70 }, { tests: 9 });
    one.categories.skill_text.words = 10;
    one.categories.docs.words = 20;
    one.categories.python.lines = 30;
    one.categories.python_tests.lines = 40;
    one.categories.bash.lines = 50;
    one.total = { files: 1, lines: 60, words: 80 };
    const size = craftSize([one], undefined);
    expect(
      size.charts.map((c) => [
        c.title,
        c.series.map((s) => [s.name, s.values]),
      ]),
    ).toEqual([
      [
        "Words",
        [
          ["skill text", [10]],
          ["docs", [20]],
        ],
      ],
      [
        "Lines of code",
        [
          ["python", [30]],
          ["python tests", [40]],
          ["bash", [50]],
        ],
      ],
      ["Tests", [["tests", [9]]]],
      ["Total lines", [["all files", [60]]]],
      ["Total words", [["all files", [80]]]],
      ["Skill words", [["rules", [70]]]],
    ]);
  });

  it("lists the newest release's skills by words, most first, then the other skills by name", () => {
    const size = craftSize(
      [
        release("2.0.0", { zeta: 1, old: 5, spec: 900 }),
        release("2.1.0", { spec: 10, rules: 30, plan: 30, alpha: 20 }),
      ],
      undefined,
    );
    expect(size.skills).toEqual([
      "plan",
      "rules",
      "alpha",
      "spec",
      "old",
      "zeta",
    ]);
  });

  it("charts the asked skill, with no point where a release does not have it", () => {
    const size = craftSize(
      [
        release("2.0.0", { rules: 10, old: 5 }),
        release("2.1.0", { rules: 20, old: 6 }),
        release("2.2.0", { rules: 30, fresh: 4 }),
      ],
      "fresh",
    );
    expect(size.skill).toBe("fresh");
    expect(chartOf(size, "Skill words").series[0]).toEqual({
      name: "fresh",
      values: [null, null, 4],
      changes: [null, null, null],
    });
    const old = craftSize(
      [
        release("2.0.0", { old: 5 }),
        release("2.1.0", { old: 6 }),
        release("2.2.0", { rules: 1 }),
      ],
      "old",
    );
    expect(chartOf(old, "Skill words").series[0].values).toEqual([5, 6, null]);
  });

  for (const asked of [undefined, "", "../x", "unknown", "constructor"])
    it(`with skill ${JSON.stringify(asked)}, charts the first skill`, () => {
      const size = craftSize([release("2.0.0", { small: 1, big: 9 })], asked);
      expect(size.skill).toBe("big");
      expect(chartOf(size, "Skill words").series[0].name).toBe("big");
    });

  it("with no skill in any release, has no Skill words chart and no skill", () => {
    const size = craftSize([release("2.0.0")], "rules");
    expect(size.skill).toBeNull();
    expect(size.skills).toEqual([]);
    expect(titles(size)).not.toContain("Skill words");
  });

  it("gives the oldest release first version, and each other release its change against the nearest older value", () => {
    const releases = [
      release("2.0.0", {}, { tests: 100 }),
      release("2.1.0", {}, { tests: null }),
      release("2.2.0", {}, { tests: 150 }),
      release("2.3.0", {}, { tests: 150 }),
      release("2.4.0", {}, { tests: 147 }),
    ];
    const tests = chartOf(craftSize(releases, undefined), "Tests").series[0];
    expect(tests.values).toEqual([100, null, 150, 150, 147]);
    expect(tests.changes).toEqual([
      { kind: "first" },
      null,
      { kind: "change", percent: 50, vs: "2.0.0" },
      { kind: "change", percent: 0, vs: "2.2.0" },
      { kind: "change", percent: -2, vs: "2.3.0" },
    ]);
  });

  it("gives no change line against a base of 0", () => {
    const releases = [release("2.0.0"), release("2.1.0")];
    releases[1].categories.bash.lines = 40;
    const bash = chartOf(craftSize(releases, undefined), "Lines of code")
      .series[2];
    expect(bash.changes).toEqual([{ kind: "first" }, null]);
  });

  it("says whether a release has no test count", () => {
    expect(craftSize([release("2.0.0")], undefined).missingTests).toBe(false);
    expect(
      craftSize([release("2.0.0", {}, { tests: null })], undefined)
        .missingTests,
    ).toBe(true);
  });

  it("gives each chart the round top of its largest value", () => {
    const one = release("2.0.0", { rules: 6900 }, { tests: 455 });
    one.categories.docs.words = 19400;
    const size = craftSize([one], undefined);
    expect(size.charts.map((c) => c.top)).toEqual([20000, 1, 500, 1, 1, 8000]);
  });

  it("with no readable release, has no versions and no skill", () => {
    const size = craftSize([], undefined);
    expect(size.versions).toEqual([]);
    expect(size.skill).toBeNull();
    expect(size.charts.every((c) => c.top === 1)).toBe(true);
  });
});

describe("roundTop", () => {
  const cases: [number, number][] = [
    [19400, 20000],
    [4210, 5000],
    [455, 500],
    [7940, 8000],
    [56800, 60000],
    [6900, 8000],
    [100, 100],
    [101, 200],
    [0, 1],
  ];
  for (const [max, top] of cases)
    it(`rounds ${max} up to ${top}`, () => expect(roundTop(max)).toBe(top));
});
