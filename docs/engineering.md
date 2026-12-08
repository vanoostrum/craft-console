# Engineering rules

Craft Console's project rules. The project rules win over the `nextjs` profile and the shared rules of craft.

## Architecture

- **One app, no backend.** Craft Console is one Next.js app. Server components read the data, and the browser only renders and toggles views. Do not add a separate backend service. Source: `docs/adr/0001-one-nextjs-app.md`.
- **No stored copy of the data.** The pages read the bucket and Linear on each request, through `cachedRead`, and keep no copy. Do not add a database or a blob store until reads on request get too slow. Source: `docs/adr/0002-no-database-in-v1.md`, `src/lib/cached-read.ts`.
- **No login code.** Vercel Authentication guards every deployment. Do not add login code, an OAuth app, or auth secrets. Source: `docs/adr/0004-vercel-authentication.md`.

## Data

- **Readers picked by CONSOLE_DATA.** The data layer is pure functions on two readers: the bucket and Linear. Each reader has a fixture version and a live version, and `CONSOLE_DATA` picks one. Source: `docs/adr/0003-data-layer-on-a-reader.md`, `src/lib/readers.ts`.
- **Register each fixture.** A new session fixture in `src/fixtures/sessions/` is imported in `src/fixtures/index.ts`, or no reader sees it. Source: `src/fixtures/index.ts`.
- **Only metadata.json.** The Console reads the `metadata.json` of each session, never its transcript. The segment fields of ADR 0005 are a contract with craft's upload hook: a change to a field name changes both repositories. A session without the newer fields still parses. Source: `docs/adr/0005-session-metadata-v2.md`, `src/lib/session-metadata.ts`.
- **One price table.** Prices live in `src/lib/prices.ts`, and every session is priced with the current table. A model that is not in the table has no price: its tokens are left out, and the page says that cost is missing. Never price it at zero. Source: `docs/adr/0006-price-table.md`, `src/lib/cost.ts`.

## Tests and checks

- **No real calls in tests.** A test of live data runs against the local stub in `e2e/live-stub.ts`, with every credential blank and an empty `HOME`. Source: `e2e/live.spec.ts`, `.claude/skills/project-verify/SKILL.md`.
- **A fixed clock for fixtures.** With the fixtures, the tests set `CONSOLE_NOW` to `2026-11-22T12:00:00Z`, in `playwright.config.ts` and in the env of the `e2e` CI job. `CONSOLE_NOW` has no effect on live data. Source: `playwright.config.ts`, `.github/workflows/ci.yml`, `src/lib/console-data.ts`.
- **Keep the design checks strict.** When a gallery page fails a design check, fix the page through `craft:design`. Do not weaken the check. Source: `.claude/skills/project-verify/SKILL.md`, `tests/design/failures.spec.ts`.
- **Playwright matches the image.** `@playwright/test` stays at the version whose Chromium is in the cloud image. Change it only after checking the image. Source: `.claude/skills/project-verify/SKILL.md`, `package.json`.

## In CLAUDE.md

These rules are in `CLAUDE.md`. Each bullet links its line.

- **Synthetic fixtures.** [CLAUDE.md line 11](../CLAUDE.md?plain=1#L11)
- **pnpm with exact versions.** [CLAUDE.md line 20](../CLAUDE.md?plain=1#L20)
- **All checks pass.** [CLAUDE.md line 21](../CLAUDE.md?plain=1#L21)
- **Tests first.** [CLAUDE.md line 22](../CLAUDE.md?plain=1#L22)
- **Test seams.** [CLAUDE.md line 23](../CLAUDE.md?plain=1#L23)
- **Coverage on every run.** [CLAUDE.md line 24](../CLAUDE.md?plain=1#L24)
- **Run the checks with the skill.** [CLAUDE.md line 25](../CLAUDE.md?plain=1#L25)
- **Unknown skills.** [CLAUDE.md line 27](../CLAUDE.md?plain=1#L27)
- **Every change through craft.** [CLAUDE.md line 33](../CLAUDE.md?plain=1#L33)
