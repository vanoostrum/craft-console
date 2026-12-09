import { describe, expect, it } from "vitest";
import {
  consoleNow,
  consoleSettings,
  parseDataSource,
  parseMaxPlanEur,
} from "./console-data";

const DEFAULT_GCS_URL = "https://storage.googleapis.com";
const DEFAULT_LINEAR_URL = "https://api.linear.app";

describe("consoleSettings", () => {
  it("gives the default of each setting when nothing is set", () => {
    const before = Date.now();
    const settings = consoleSettings({});
    expect(settings).toEqual({
      source: "fixtures",
      maxPlanEur: 93,
      now: expect.any(Date),
      gcsUrl: DEFAULT_GCS_URL,
      linearUrl: DEFAULT_LINEAR_URL,
      linearApiKey: undefined,
      gcsCredentialsJson: undefined,
      googleApplicationCredentials: undefined,
      home: undefined,
    });
    expect(settings.now.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("counts an empty value as not set, for every setting", () => {
    // now is the real clock in both, so it is only checked to be a date.
    expect(
      consoleSettings({
        CONSOLE_DATA: "",
        CONSOLE_MAX_PLAN_EUR: "",
        CONSOLE_NOW: "",
        CONSOLE_GCS_URL: "",
        CONSOLE_LINEAR_URL: "",
        LINEAR_API_KEY: "",
        GCS_CREDENTIALS_JSON: "",
        GOOGLE_APPLICATION_CREDENTIALS: "",
        HOME: "",
      }),
    ).toEqual({ ...consoleSettings({}), now: expect.any(Date) });
  });

  it("reads each setting that has a value", () => {
    expect(
      consoleSettings({
        CONSOLE_DATA: "fixtures",
        CONSOLE_MAX_PLAN_EUR: "100",
        CONSOLE_NOW: "2026-11-22T12:00:00Z",
        CONSOLE_GCS_URL: "http://127.0.0.1:4001",
        CONSOLE_LINEAR_URL: "http://127.0.0.1:4002",
        LINEAR_API_KEY: "synthetic-key",
        GCS_CREDENTIALS_JSON: "{}",
        GOOGLE_APPLICATION_CREDENTIALS: "/synthetic/adc.json",
        HOME: "/synthetic/home",
      }),
    ).toEqual({
      source: "fixtures",
      maxPlanEur: 100,
      now: new Date("2026-11-22T12:00:00Z"),
      gcsUrl: "http://127.0.0.1:4001",
      linearUrl: "http://127.0.0.1:4002",
      linearApiKey: "synthetic-key",
      gcsCredentialsJson: "{}",
      googleApplicationCredentials: "/synthetic/adc.json",
      home: "/synthetic/home",
    });
  });

  it.each(["CONSOLE_GCS_URL", "CONSOLE_LINEAR_URL"])(
    "refuses a %s that is not a URL and names the variable",
    (name) => {
      expect(() => consoleSettings({ [name]: "x" })).toThrow(
        `${name}="x" is not a URL.`,
      );
    },
  );
});

describe("parseDataSource", () => {
  it.each([
    [undefined, "fixtures"],
    ["", "fixtures"],
    ["fixtures", "fixtures"],
    ["live", "live"],
  ] as const)("reads %j as %s", (value, source) => {
    expect(parseDataSource(value)).toBe(source);
  });

  it.each(["Live", "fixture", "FIXTURES", " live"])(
    "refuses %j and names the value and the allowed values",
    (value) => {
      expect(() => parseDataSource(value)).toThrow(
        `CONSOLE_DATA="${value}" is not a data source. Use fixtures or live.`,
      );
    },
  );
});

describe("parseMaxPlanEur", () => {
  it.each([
    [undefined, 93],
    ["", 93],
    ["93", 93],
    ["93.50", 93.5],
    ["100", 100],
    ["0.5", 0.5],
  ] as const)("reads %j as %d", (value, eur) => {
    expect(parseMaxPlanEur(value)).toBe(eur);
  });

  it.each([
    "abc",
    "0",
    "0.00",
    "-5",
    " 93",
    "93 ",
    "93,50",
    "1e2",
    "Infinity",
    "€93",
  ])("refuses %j and names the value", (value) => {
    expect(() => parseMaxPlanEur(value)).toThrow(
      `CONSOLE_MAX_PLAN_EUR="${value}" is not a positive number of euros, such as 93 or 93.50.`,
    );
  });
});

describe("consoleNow", () => {
  it("reads CONSOLE_NOW with the fixtures", () => {
    expect(consoleNow("fixtures", "2026-11-22T12:00:00Z").toISOString()).toBe(
      "2026-11-22T12:00:00.000Z",
    );
    expect(
      consoleNow("fixtures", "2026-11-22T13:00:00+01:00").toISOString(),
    ).toBe("2026-11-22T12:00:00.000Z");
  });

  it.each([
    ["fixtures", undefined],
    ["fixtures", ""],
    ["live", "2026-11-22T12:00:00Z"],
  ] as const)("uses the real clock for %s with %j", (source, value) => {
    const before = Date.now();
    const now = consoleNow(source, value).getTime();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });

  it.each([
    "tomorrow",
    "2026-11-22",
    "2026-13-01T00:00:00Z",
    "2026-11-22T12:00:00",
  ])("refuses %j and names the value", (value) => {
    expect(() => consoleNow("fixtures", value)).toThrow(
      `CONSOLE_NOW="${value}" is not an ISO time, such as 2026-11-22T12:00:00Z.`,
    );
  });
});
