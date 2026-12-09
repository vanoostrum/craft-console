// `pnpm metrics` prints the metric report. Each test runs the script as a subprocess in a small git
// repo with a `main` branch and a `feature` branch, as a craft PR has, with the real ESLint, Vitest,
// and jscpd of this checkout.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { ROOT } from "./repo-text";

const SCRIPT = join(ROOT, "scripts", "metric-report.ts");
const NEW = "—";
// The project's own settings: a text reporter and a coverage include of `src/lib/` only. The
// report's `crap` run must use its own reporter and include over these.
const VITEST_CONFIG = `import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["src/**/*.test.ts"],
    coverage: { provider: "v8", include: ["src/lib/**/*.ts"], reporter: ["text"] },
  },
});
`;
const APP = `export function grow(n: number): number {
  return n + 1;
}

export function keep(n: number): number {
  return n;
}

export function drop(n: number): number {
  return n;
}

export const pick = (items: number[]) =>
  items.filter((item) => {
    // keep the big ones
    if (item > 1) return true;
    return item < -1;
  });
`;
// Two comment lines on top move every function down; grow gets a branch; drop goes; the comment
// in the anonymous function of pick changes, and its code does not.
const APP_CHANGED = `// A small app.
// It grows and picks numbers.
export function grow(n: number): number {
  if (n < 0) return 0;
  return n + 1;
}

export function keep(n: number): number {
  return n;
}

export const pick = (items: number[]) =>
  items.filter((item) => {
    // keep only the big ones
    if (item > 1) return true;
    return item < -1;
  });
`;
const APP_TEST = `import { expect, test } from "vitest";
import { grow, pick } from "@/lib/app";

test("grow", () => expect(grow(1)).toBe(2));
test("pick", () => expect(pick([2, 0])).toEqual([2]));
`;
// Outside the project's coverage include. No test imports it at the base; a test does at the head.
const SIGN = `export function sign(n: number): number {
  if (n < 0) return -1;
  return 1;
}
`;
const SIGN_CHANGED = `export function sign(n: number): number {
  // The sign of n.
  if (n < 0) return -1;
  return 1;
}
`;
const SIGN_TEST = `import { expect, test } from "vitest";
import { sign } from "@/other/sign";

test("sign", () => expect([sign(-2), sign(2)]).toEqual([-1, 1]));
`;
const LONG = `export function long(n: number): number {
  const a = n + 1;
  const b = a + 2;
  const c = b + 3;
  const d = c + 4;
  const e = d + 5;
  const f = e + 6;
  return f;
}
`;
// A block of well over 50 tokens, so a copy of it is a clone for jscpd.
const twin = (
  name: string,
) => `export function ${name}(rows: { id: string; cost: number }[]) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const before = totals.get(row.id) ?? 0;
    totals.set(row.id, before + row.cost * 2 + Math.round(row.cost / 3));
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([id, cost]) => ({ id, cost }));
}
`;
const PAGE = `export default function Page() {
  return null;
}
`;
const PAGE_CHANGED = `export default function Page() {
  return process.env.EMPTY ? null : null;
}
`;

type Files = Record<string, string | null>;

const git = (cwd: string, ...args: string[]) => {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
    },
  });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
};

// Write each file, or delete it for `null`.
const write = (dir: string, files: Files) => {
  for (const [path, text] of Object.entries(files)) {
    const file = join(dir, path);
    if (text === null) {
      unlinkSync(file);
      continue;
    }
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
};

// Link this checkout's dependencies into `dir`, each but the ones in `without`.
const linkModules = (dir: string, without: string[]) => {
  const modules = join(ROOT, "node_modules");
  mkdirSync(join(dir, "node_modules", ".bin"), { recursive: true });
  for (const name of readdirSync(modules))
    if (name !== ".bin" && !without.includes(name))
      symlinkSync(join(modules, name), join(dir, "node_modules", name));
  for (const name of readdirSync(join(modules, ".bin")))
    if (!without.includes(name))
      symlinkSync(
        join(modules, ".bin", name),
        join(dir, "node_modules", ".bin", name),
      );
};

// A repo with `base` on `main`, and `head` committed on `feature` on top of it.
const makeRepo = (base: Files, head: Files, without: string[] = []) => {
  const dir = mkdtempSync(join(tmpdir(), "metric-repo-"));
  copyFileSync(join(ROOT, "eslint.config.mjs"), join(dir, "eslint.config.mjs"));
  write(dir, {
    "package.json": '{ "type": "module" }\n',
    ".gitignore": "node_modules/\n",
    "vitest.config.ts": VITEST_CONFIG,
    ...base,
  });
  linkModules(dir, without);
  git(dir, "init", "--quiet", "--initial-branch=main");
  git(dir, "add", "-A");
  git(dir, "commit", "--quiet", "--no-gpg-sign", "-m", "base");
  git(dir, "checkout", "--quiet", "-b", "feature");
  write(dir, head);
  git(dir, "add", "-A");
  git(dir, "commit", "--quiet", "--no-gpg-sign", "-m", "head");
  return dir;
};

const report = (dir: string, ...args: string[]) => {
  const result = spawnSync("node", [SCRIPT, ...args], {
    cwd: dir,
    encoding: "utf8",
    timeout: 180_000,
  });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
};

const rows = (text: string) =>
  text
    .split("\n")
    .filter((line) => line.startsWith("| ") && !line.startsWith("| Metric "));

const rowsOf = (text: string, where: string) =>
  rows(text).filter((row) => row.split(" | ")[1] === where);

const BASE: Files = {
  "src/lib/app.ts": APP,
  "src/lib/app.test.ts": APP_TEST,
  "src/other/sign.ts": SIGN,
  "src/lib/old-name.ts": LONG,
  "src/lib/gone.ts": "export const gone = (n: number) => n * 2;\n",
  "src/lib/twin-a.ts": twin("totalA"),
  "src/app/page.tsx": PAGE,
  "e2e/flow.spec.ts": "export const flow = 1;\n",
};
const HEAD: Files = {
  "src/lib/app.ts": APP_CHANGED,
  "src/other/sign.ts": SIGN_CHANGED,
  "src/other/sign.test.ts": SIGN_TEST,
  "src/lib/old-name.ts": null,
  "src/lib/new-name.ts": LONG.replace("return f;", "return f + 1;"),
  "src/lib/gone.ts": null,
  "src/lib/added.ts":
    "export function fresh(n: number): number {\n  return n;\n}\n",
  "src/lib/twin-b.ts": twin("totalB"),
  "src/app/page.tsx": PAGE_CHANGED,
  "e2e/flow.spec.ts": twin("flow"),
};

test.describe("the PR form", () => {
  test.describe.configure({ timeout: 240_000 });
  let dir = "";
  let output = "";

  test.beforeAll(() => {
    dir = makeRepo(BASE, HEAD);
    output = report(dir, "--base", "main");
  });
  test.afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test("starts with the head commit and the tools, and holds no threshold", () => {
    const sha = git(dir, "rev-parse", "HEAD").trim();
    const lines = output.split("\n");
    expect(lines[0]).toBe(`Head: ${sha}`);
    expect(lines[1]).toMatch(
      /^Tools: complexity: ESLint [\d.]+, crap: ESLint [\d.]+ and Vitest [\d.]+ with @vitest\/coverage-v8 [\d.]+, duplication: jscpd 5\.4\.3, file length: line count$/,
    );
    expect(lines[3]).toBe("| Metric | Where | Base | Head |");
    expect(output).not.toMatch(/threshold|Not measured/i);
  });

  test("a changed function shows its base value from the merge base", () => {
    expect(rowsOf(output, "src/lib/app.ts:grow")).toEqual([
      "| complexity | src/lib/app.ts:grow | 1 | 2 |",
      "| crap | src/lib/app.ts:grow | 1.0 | 2.0 |",
    ]);
  });

  test("an anonymous function that moved down keeps its base value through the hunks", () => {
    expect(rowsOf(output, "src/lib/app.ts:13")).toEqual([
      "| complexity | src/lib/app.ts:13 | 2 | 2 |",
      "| crap | src/lib/app.ts:13 | 2.0 | 2.0 |",
    ]);
  });

  test("a deleted function or file has no row", () => {
    expect(output).not.toContain("app.ts:drop");
    expect(output).not.toContain("gone.ts");
    expect(output).not.toContain("old-name.ts");
  });

  test("a new function or file shows — as its base", () => {
    expect(rowsOf(output, "src/lib/added.ts")).toEqual([
      `| file length | src/lib/added.ts | ${NEW} | 3 |`,
      `| duplication | src/lib/added.ts | ${NEW} | 0 |`,
    ]);
    expect(rowsOf(output, "src/lib/added.ts:fresh")).toEqual([
      `| complexity | src/lib/added.ts:fresh | ${NEW} | 1 |`,
      // No unit test imports it, so it counts as 0% covered: 1² × 1³ + 1.
      `| crap | src/lib/added.ts:fresh | ${NEW} | 2.0 |`,
    ]);
  });

  test("a renamed file takes its base from the old path", () => {
    expect(rowsOf(output, "src/lib/new-name.ts")[0]).toBe(
      "| file length | src/lib/new-name.ts | 9 | 9 |",
    );
    expect(rowsOf(output, "src/lib/new-name.ts:long")[0]).toBe(
      "| complexity | src/lib/new-name.ts:long | 1 | 1 |",
    );
  });

  test("crap at the base comes from the base's own tests, with the report's own coverage settings", () => {
    // complexity 2: 0% covered at the base (2² + 2), fully covered at the head.
    expect(rowsOf(output, "src/other/sign.ts:sign")).toEqual([
      "| complexity | src/other/sign.ts:sign | 2 | 2 |",
      "| crap | src/other/sign.ts:sign | 6.0 | 2.0 |",
    ]);
  });

  test("a copy of other code counts its cloned lines, and the tests have no duplication", () => {
    expect(rowsOf(output, "src/lib/twin-b.ts")[1]).toMatch(
      new RegExp(
        `^\\| duplication \\| src/lib/twin-b.ts \\| ${NEW} \\| [1-9]\\d* \\|$`,
      ),
    );
    expect(
      rows(output).filter((row) => row.includes("e2e/flow.spec.ts")),
    ).toEqual([
      "| file length | e2e/flow.spec.ts | 1 | 8 |",
      "| complexity | e2e/flow.spec.ts:flow | — | 3 |",
      // Two anonymous functions on one line take the column too.
      "| complexity | e2e/flow.spec.ts:7:44 | — | 1 |",
      "| complexity | e2e/flow.spec.ts:7:77 | — | 1 |",
    ]);
  });

  test("src/app/ has complexity and no crap", () => {
    expect(rowsOf(output, "src/app/page.tsx:Page")).toEqual([
      "| complexity | src/app/page.tsx:Page | 1 | 2 |",
    ]);
  });

  test("a ref with no merge base gives a Not measured line per metric, and exit 0", () => {
    const lines = report(dir, "--base", "no-such-ref").split("\n");
    expect(lines.slice(3)).toEqual([
      "| Metric | Where | Base | Head |",
      "|---|---|---|---|",
      "Not measured: complexity — no merge base with no-such-ref",
      "Not measured: crap — no merge base with no-such-ref",
      "Not measured: duplication — no merge base with no-such-ref",
      "Not measured: file length — no merge base with no-such-ref",
      "",
    ]);
  });
});

test("the codebase form has a row per file and function of the whole repo at the head", () => {
  test.setTimeout(240_000);
  const dir = makeRepo(BASE, {
    ...HEAD,
    "src/lib/twice.ts": `export function one() {
  const inner = () => 1;
  return inner();
}

export function two() {
  const inner = () => 2;
  return inner();
}
`,
  });
  try {
    const output = report(dir, "--codebase");
    expect(output.split("\n").slice(3, 5)).toEqual([
      "| Metric | Where | Value |",
      "|---|---|---|",
    ]);
    expect(rowsOf(output, "src/lib/app.ts:keep")).toEqual([
      "| complexity | src/lib/app.ts:keep | 1 |",
      // No test calls keep: 0% covered.
      "| crap | src/lib/app.ts:keep | 2.0 |",
    ]);
    // Two functions of one name in one file both take the line form.
    expect(rows(output).filter((row) => row.includes("twice.ts:"))).toEqual([
      "| complexity | src/lib/twice.ts:one | 1 |",
      "| crap | src/lib/twice.ts:one | 2.0 |",
      "| complexity | src/lib/twice.ts:2 | 1 |",
      "| crap | src/lib/twice.ts:2 | 2.0 |",
      "| complexity | src/lib/twice.ts:two | 1 |",
      "| crap | src/lib/twice.ts:two | 2.0 |",
      "| complexity | src/lib/twice.ts:7 | 1 |",
      "| crap | src/lib/twice.ts:7 | 2.0 |",
    ]);
    expect(rowsOf(output, "src/lib/gone.ts")).toEqual([]);
    expect(rowsOf(output, "e2e/flow.spec.ts")).toEqual([
      "| file length | e2e/flow.spec.ts | 8 |",
    ]);
    expect(output).not.toContain("Not measured");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const FAILING_TEST = `import { expect, test } from "vitest";

test("fails", () => expect(1).toBe(2));
`;

for (const where of ["base", "head"])
  test(`failing unit tests at the ${where} leave crap out and keep the other metrics`, () => {
    test.setTimeout(240_000);
    const failing = { "src/lib/fail.test.ts": FAILING_TEST };
    const base = where === "base" ? { ...BASE, ...failing } : BASE;
    const head =
      where === "base"
        ? { ...HEAD, "src/lib/fail.test.ts": null }
        : { ...HEAD, ...failing };
    const dir = makeRepo(base, head);
    try {
      const output = report(dir, "--base", "main");
      expect(output).toContain(
        `Not measured: crap — vitest failed at ${where}`,
      );
      expect(rows(output).filter((row) => row.startsWith("| crap "))).toEqual(
        [],
      );
      expect(rowsOf(output, "src/lib/app.ts:grow")).toEqual([
        "| complexity | src/lib/app.ts:grow | 1 | 2 |",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

test("with an uncommitted change, the head line says dirty and the report measures the change", () => {
  test.setTimeout(240_000);
  const dir = makeRepo(BASE, HEAD);
  try {
    write(dir, {
      "src/lib/added.ts":
        "export function fresh(n: number): number {\n  return n ? n : 0;\n}\n",
    });
    const output = report(dir, "--base", "main");
    const sha = git(dir, "rev-parse", "HEAD").trim();
    expect(output.split("\n")[0]).toBe(`Head: ${sha}-dirty`);
    expect(rowsOf(output, "src/lib/added.ts:fresh")[0]).toBe(
      `| complexity | src/lib/added.ts:fresh | ${NEW} | 2 |`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("without jscpd, the report says duplication is not measured and has no duplication rows", () => {
  test.setTimeout(240_000);
  const dir = makeRepo(BASE, HEAD, ["jscpd"]);
  try {
    const output = report(dir, "--base", "main");
    expect(output.split("\n")[1]).not.toContain("jscpd");
    expect(output).toContain("Not measured: duplication — jscpd not installed");
    expect(
      rows(output).filter((row) => row.startsWith("| duplication ")),
    ).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
