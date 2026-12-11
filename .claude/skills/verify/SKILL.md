---
name: verify
description: Build, start, and drive Craft Console with fixtures, check the Projects numbers against the fixture totals, and save screenshots of each page at desktop and phone width next to the gallery page. Use to prove a change in the running app, not just in tests. For lint, type check, and tests, use project-verify.
---

# Verify Craft Console in the running app

Craft Console is a Next.js app. Its entry points are its pages and routes. This skill builds and starts it with `CONSOLE_DATA=fixtures`, waits for `/api/health`, opens each page in Chromium, and saves evidence. There is no login to turn off: Vercel Authentication guards the deployments, not the app.

All commands run from the repository root:

```bash
export CONSOLE_VERIFY_RUN=$(date +%Y%m%d-%H%M%S)
V=.claude/skills/verify/scripts/console-verify
$V launch    # install, build, start with fixtures on a free port, wait for /api/health
$V drive     # open each page, check the numbers, save screenshots; then each Projects state on the stub
$V error     # the error page: its own app with a wrong setting, checked and saved next to the gallery
$V live      # the live step: a fresh app on CONSOLE_DATA=live, checked against gcloud and the Linear API; then /versions once
$V cleanup   # stop the app
```

- `launch` prints `ready: <url> run=<id>`, or the server log and a non-zero exit when `/api/health` does not answer `ok` in 60 seconds. Set `CONSOLE_VERIFY_PORT` to pick the port. State and logs go to `.verify/<run id>/`, which git ignores.
- `drive` prints a transcript per page and ends with `PASS` or `FAIL` and the reasons. It fails when a page does not answer 200 (404 for the not-found page), when a page scrolls sideways, when any page shows a "Read at" line, when the Projects rows differ from the totals it computes from `src/fixtures/`, when a project page's Total and tiles differ from its overview row, or when the Craft versions rows are not newest first with "Unknown version" last. It then runs `states.mjs`, which opens Projects and Craft versions on `CONSOLE_DATA=live` against the synthetic stub from `e2e/live-stub.ts`, once per state (default, empty, error, skipped files), and for Craft versions also once per Craft size state (size empty, size error, size skipped files, size no tests), next to the gallery page of that state.
- `error` needs the build of `launch`. It starts its own app with `next start` on a free port, on fixtures with a wrong `CONSOLE_MAX_PLAN_EUR`, because `pnpm start` stops on a wrong setting. It ends with `PASS` or `FAIL` and the reasons, as `features/error.md` says, and stops its app.
- Evidence goes to `.verify/<run id>/evidence/<feature>/`: `transcript.txt`, and for each platform in `design/README.md` (desktop 1280×800, mobile 390×844) `app_<feature>_<platform>.png` and `gallery_<feature>_<platform>.png`. Compare each app screenshot with its gallery screenshot.
- The gallery pages name IBM Plex but do not load it. `drive` loads the app's own Plex font files into each gallery page before its screenshot, so a font missing on the machine does not show up as a difference.
- `drive` checks numbers and states, and saves screenshots. The design checks of each page and route (contrast, visibility, primary action, focus outline) are Playwright tests in `tests/design/`: run them with `pnpm exec playwright test --project=design`, as the `project-verify` skill says.
- Chromium comes from `@playwright/test` 1.63.0, the version in the cloud image.

## Feature map

One file per entry point in `features/`, with its recipe:

| Feature                                                             | File                          | State              |
| ------------------------------------------------------------------- | ----------------------------- | ------------------ |
| Projects `/` and `/?shade=time`                                     | `features/projects.md`        | driven             |
| Projects states on live data                                        | `features/projects-states.md` | driven by `drive`  |
| Projects on real live data                                          | `features/projects-live.md`   | driven by `live`   |
| Project page, with Shade by                                         | `features/project.md`         | driven             |
| A level folded open                                                 | `features/project.md`         | driven             |
| Craft versions `/versions`, with the Craft size panel and `?skill=` | `features/craft-versions.md`  | driven             |
| Craft versions and Craft size states                                | `features/projects-states.md` | driven by `drive`  |
| Health `/api/health`                                                | `features/health.md`          | driven by `launch` |
| Error page, on any page                                             | `features/error.md`           | driven by `error`  |

The live step reads the real bucket and Linear. Run it in a Claude cloud session, where the proxy adds the credentials. Its evidence holds real repository names and counts: keep it out of the public repository and its PRs.
