import { describe, expect, it } from "vitest";
import { consoleSettings } from "./console-data";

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

  it("keeps the message of a wrong CONSOLE_DATA", () => {
    expect(() => consoleSettings({ CONSOLE_DATA: "fixture" })).toThrow(
      'CONSOLE_DATA="fixture" is not a data source. Use fixtures or live.',
    );
  });
});
