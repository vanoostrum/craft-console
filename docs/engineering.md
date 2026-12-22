# Engineering rules

Craft Console's project rules. The project rules win over the `nextjs` profile and the shared rules of craft.

## Data

- **Register each fixture.** A new session fixture in `src/fixtures/sessions/`, or release metrics fixture in `src/fixtures/releases/`, is imported in `src/fixtures/index.ts`, or no reader sees it. Source: `src/fixtures/index.ts`.
- **One version order.** Order craft versions only with the comparator in `src/lib/craft-versions.ts`, and do not write a second compare of version parts. Source: lesson, https://github.com/vanoostrum/craft-console/pull/22
- **One place for the stored no-repo value.** Only `src/lib/session-metadata.ts` writes the stored no-repo value `"no-repo"` in the TypeScript code of `src/`. Other code and the unit tests get its stored or URL form from `repoSlug`. The rule does not cover the session fixtures in `src/fixtures/`, which hold the value as data, or the unit test of `session-metadata.ts`, which checks that the parser takes it. The CSS class `no-repo` of the projects table row, as in `src/app/page.tsx`, is a class name, not the stored value. `tests/repo/no-repo-value.spec.ts` checks the rule. Source: lesson, https://github.com/vanoostrum/craft-console/pull/19

## Tests and checks

- **No real calls in tests.** A test of live data runs against the local stub in `e2e/live-stub.ts`, with every credential blank and an empty `HOME`. Source: `e2e/live.spec.ts`, `.claude/skills/project-verify/SKILL.md`.
- **A fixed clock for fixtures.** With the fixtures, the tests set `CONSOLE_NOW` to `2026-11-22T12:00:00Z`, in `playwright.config.ts` and in the env of the `e2e` CI job. `CONSOLE_NOW` has no effect on live data. Source: `playwright.config.ts`, `.github/workflows/ci.yml`, `src/lib/console-data.ts`.
- **Keep the design checks strict.** When a gallery page fails a design check, fix the page through `craft:design`. Do not weaken the check. Source: `.claude/skills/project-verify/SKILL.md`, `tests/design/failures.spec.ts`.
- **Playwright matches the image.** `@playwright/test` stays at the version whose Chromium is in the cloud image. Change it only after checking the image. Source: `.claude/skills/project-verify/SKILL.md`, `package.json`.
- **One copy of a page's expected copy.** The expected copy that a verify script and an e2e test both check has one home, `e2e/page-copy.ts`. The script imports it from there, and does not write its own copy. Expected copy is any text that a check looks for on a page: headings, notices, row labels, link labels, titles, and text markers such as "Read at". A fixture plan or milestone title that a verify script and an e2e test both check as a row label belongs there too, such as `NAP_TIME_MILESTONE` and `NAP_TIME_PLAN`. A plan or milestone title that only the tests check stays in the tests. A ticket key, a repository name, and a craft version stay data from `src/fixtures/`, not copy. `tests/repo/expected-copy.spec.ts` fails when a script in `.claude/skills/verify/scripts/` holds a string literal equal to a string of `e2e/page-copy.ts`, or a copy of a regular expression there, such as `ERROR_NOTICE`: a regular expression literal or a string literal with the same pattern, or a string literal with a text that it matches. Source: lesson, https://github.com/vanoostrum/craft-console/pull/21; Findings log #3, https://github.com/vanoostrum/craft-console/pull/26; Findings log #9, https://github.com/vanoostrum/craft-console/pull/30
- **One list of gallery pages.** A test that needs the gallery pages imports `GALLERY_PAGES` from `tests/design/gallery.ts`, and does not list the files itself. Source: lesson, https://github.com/vanoostrum/craft-console/pull/14
- **One way to run git.** Code, tests, and scripts in TypeScript run git with `git` from `scripts/metric-report/tool-runs.ts`, or with `run` from that module for a call that may fail, and list the repo's tracked files with `presentTrackedFiles` from that module. They do not spawn git themselves, and do not run `git ls-files` themselves. `tests/repo/git-runs.spec.ts` checks the rule. Source: Findings log #2, https://github.com/vanoostrum/craft-console/pull/25; Findings log #5, https://github.com/vanoostrum/craft-console/pull/27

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
