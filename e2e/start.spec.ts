import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { LiveStub, startLiveApp } from "./live-stub";

const start = (value: string, env: Record<string, string> = {}) =>
  spawnSync("pnpm", ["start"], {
    env: { ...process.env, CONSOLE_DATA: value, PORT: "3199", ...env },
    encoding: "utf8",
    timeout: 30_000,
  });

test("the start script with CONSOLE_DATA=live starts the app against the stub", async () => {
  const stub = new LiveStub();
  await stub.start();
  try {
    const app = await startLiveApp(stub);
    try {
      const health = await fetch(`${app.url}/api/health`);
      expect(await health.text()).toBe("ok");
    } finally {
      app.stop();
    }
  } finally {
    await stub.stop();
  }
});

test("pnpm start with a wrong CONSOLE_DATA exits and names the allowed values", () => {
  const result = start("fixture");
  expect(result.status).not.toBe(0);
  expect(result.status).not.toBeNull();
  expect(result.stdout + result.stderr).toContain(
    'CONSOLE_DATA="fixture" is not a data source. Use fixtures or live.',
  );
});

for (const value of ["abc", "0", "-5"])
  test(`pnpm start with CONSOLE_MAX_PLAN_EUR=${value} exits and names the value`, () => {
    const result = start("fixtures", { CONSOLE_MAX_PLAN_EUR: value });
    expect(result.status).not.toBe(0);
    expect(result.status).not.toBeNull();
    expect(result.stdout + result.stderr).toContain(
      `CONSOLE_MAX_PLAN_EUR="${value}" is not a positive number of euros, such as 93 or 93.50.`,
    );
  });

test("pnpm start with a wrong CONSOLE_NOW exits and names the value", () => {
  const result = start("fixtures", { CONSOLE_NOW: "tomorrow" });
  expect(result.status).not.toBe(0);
  expect(result.status).not.toBeNull();
  expect(result.stdout + result.stderr).toContain(
    'CONSOLE_NOW="tomorrow" is not an ISO time, such as 2026-11-22T12:00:00Z.',
  );
});

test("pnpm start with a CONSOLE_GCS_URL that is not a URL exits and names the variable", () => {
  const result = start("fixtures", { CONSOLE_GCS_URL: "x" });
  expect(result.status).not.toBe(0);
  expect(result.status).not.toBeNull();
  expect(result.stdout + result.stderr).toContain(
    'CONSOLE_GCS_URL="x" is not a URL.',
  );
});
