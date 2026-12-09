// Start the built app in a child process for a test, on a free port, and stop
// it again. `states.mjs` of the verify skill imports this file through
// `live-stub.ts` in plain Node, so it uses only syntax that Node can strip.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";

export type App = { url: string; log: () => string; stop: () => void };

/**
 * The wrong `CONSOLE_MAX_PLAN_EUR` of the error app. Every page throws on it,
 * and no page may show it.
 */
export const ERROR_MARKER = "wrong-plan-eur-7f3e";

/** The title of design/pages/error/default.html. */
export const ERROR_TITLE = "Error · Craft Console";

/** The heading of design/pages/error/default.html, with its sub. */
export const ERROR_HEADING =
  "Something went wrong / the Console hit an error it did not expect";

/** The bold lead of the notice of design/pages/error/default.html. */
export const ERROR_LEAD = "The page could not load.";

/** The notice copy of design/pages/error/default.html, with the error id caught. */
export const ERROR_NOTICE = new RegExp(
  `^${ERROR_LEAD.replace(".", "\\.")} Try again\\. If the error stays, check the Console's settings and its server log\\. Error id: (\\S+)\\.$`,
);

/**
 * Run `node <args>` from the repository root on a free port, with `env` over a
 * minimal env of PATH, NODE_ENV=production, and PORT, and wait for
 * `/api/health`. `name` names the app in the error when it does not start.
 */
export async function startApp(
  name: string,
  args: string[],
  env: Record<string, string>,
): Promise<App> {
  const port = await freePort();
  const root = resolve(".");
  const child = spawn("node", args, {
    cwd: root,
    detached: true,
    env: {
      PATH: `${join(root, "node_modules/.bin")}:${process.env.PATH}`,
      NODE_ENV: "production",
      PORT: String(port),
      ...env,
    },
  });
  let log = "";
  child.stdout?.on("data", (chunk) => (log += chunk));
  child.stderr?.on("data", (chunk) => (log += chunk));
  await once(child, "spawn");
  const { pid } = child;
  if (pid === undefined) throw new Error(`the ${name} has no process id`);
  const url = `http://127.0.0.1:${port}`;
  const stop = () => {
    try {
      process.kill(-pid, "SIGTERM");
    } catch (error) {
      if (!isNoSuchProcess(error)) throw error;
    }
  };
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${url}/api/health`)).ok)
        return { url, log: () => log, stop };
    } catch {
      // not up yet
    }
    if (child.exitCode !== null) break;
    await new Promise((done) => setTimeout(done, 250));
  }
  stop();
  throw new Error(`the ${name} did not start:\n${log}`);
}

/**
 * Start the built app on fixtures with `CONSOLE_MAX_PLAN_EUR` set to
 * `ERROR_MARKER`, so every page throws to the error page. It runs `next start`
 * directly, because `pnpm start` stops on the wrong setting.
 */
export function startErrorApp(): Promise<App> {
  return startApp("error app", ["node_modules/next/dist/bin/next", "start"], {
    CONSOLE_DATA: "fixtures",
    CONSOLE_NOW: "2026-11-22T12:00:00Z",
    CONSOLE_MAX_PLAN_EUR: ERROR_MARKER,
  });
}

/** The error `process.kill` throws when the process group has already stopped. */
function isNoSuchProcess(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ESRCH";
}

export function freePort(): Promise<number> {
  return new Promise((done) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => done(port));
    });
  });
}
