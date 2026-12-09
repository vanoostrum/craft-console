# The error page

The page of an unexpected error, on any page (`src/app/error.tsx`). Its gallery pages are `design/pages/error/default.html`, a server error with an error id, and `design/pages/error/no-id.html`, an error with no id.

Recipe: `$V error`, after `$V launch`, on the same build. `error.mjs` starts its own app with `startErrorApp()` from `e2e/app-server.ts`: `next start` on a free port, with `CONSOLE_DATA=fixtures`, the fixed `CONSOLE_NOW`, and the marker value `wrong-plan-eur-7f3e` in `CONSOLE_MAX_PLAN_EUR`. It waits for `/api/health`, or prints the server log and exits non-zero. Then it opens `/` at each platform and fails when:

- the status is not 500;
- the title is not `Error · Craft Console`, or the heading or the notice differs from the gallery copy;
- the error id in the notice is not in the server log;
- the page shows the marker value;
- the page scrolls sideways.

Evidence in `error/`: `transcript.txt`, and for each platform `app_error_<platform>.png` next to `gallery_error_<platform>.png` of `default.html`, and `gallery_error-no-id_<platform>.png` of `no-id.html`. No request reaches the no-id state, so it has no app screenshot. The error id differs from the gallery's `2853104117`: compare everything else.
