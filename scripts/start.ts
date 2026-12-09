// `pnpm start`: check CONSOLE_DATA, CONSOLE_MAX_PLAN_EUR, and CONSOLE_NOW, then start the built app. A wrong value
// stops here with a non-zero status, before the server serves a request.
// Node 22.18+ runs this file with its built-in type stripping (see `engines`).
import { spawn } from "node:child_process";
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
