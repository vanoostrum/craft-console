import { test } from "@playwright/test";
import type { App } from "./app-server";
import { LiveStub, startLiveApp, type Scenario } from "./live-stub";

/**
 * The test of a live page: each test gets its own stub and starts its own
 * app, so each starts with no cached read and no request of another test.
 */
export function liveTest(scenario: Scenario) {
  return test.extend<{
    /** A stub that answers from `scenario` until the test calls `stub.answer()`. */
    stub: LiveStub;
    /** Start the app against the stub. The fixture stops every app it started. */
    start: (env?: Record<string, string>) => Promise<App>;
  }>({
    stub: async ({}, provide) => {
      const stub = new LiveStub(scenario);
      await stub.start();
      await provide(stub);
      await stub.stop();
    },
    start: async ({ stub }, provide) => {
      const apps: App[] = [];
      await provide(async (env = {}) => {
        const app = await startLiveApp(stub, env);
        apps.push(app);
        return app;
      });
      for (const app of apps) app.stop();
    },
  });
}
