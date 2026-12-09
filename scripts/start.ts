// `pnpm start`: check every setting that consoleSettings parses, such as CONSOLE_DATA, CONSOLE_MAX_PLAN_EUR, CONSOLE_NOW,
// CONSOLE_GCS_URL, and CONSOLE_LINEAR_URL, then start the built app. A wrong value stops here with a non-zero status,
// before the server serves a request.
import { spawn } from "node:child_process";
// Node 22.18+ loads the .ts file with its built-in type stripping (see engines). The start script runs Node with
// --conditions=react-server, so server-only loads.
import { consoleSettings } from "../src/lib/console-data.ts";

try {
  consoleSettings(process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const child = spawn("next", ["start", ...process.argv.slice(2)], {
  stdio: "inherit",
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
