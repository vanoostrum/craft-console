# Craft versions (`/versions` and `/versions?shade=time`)

For each craft version, the average cost and craft time per phase per ticket, over all projects, newest first, with "Unknown version" last. The two totals have a change line against the next older version.

| Path                   | Gallery page                               |
| ---------------------- | ------------------------------------------ |
| `/versions`            | `design/pages/craft-versions/default.html` |
| `/versions?shade=time` | `design/pages/craft-versions/time.html`    |

The rows and numbers come from `src/fixtures/`, not from the gallery page, so compare the layout, copy, and look. With the fixtures, the 2.8.2 "cost a ticket" ends with ` *`, and the missing-model note shows under the note; the gallery does not draw that case.

Recipe: `$V drive`. It opens both paths at desktop and phone width, checks the current tab, the current Shade by link, that the page does not scroll sideways and has no "Read at" line, that the versions are newest first by a numeric compare with "Unknown version" last, that the Unknown version row has no shade class, and that no cell shows `NaN`. It logs each row with its shade classes. Evidence: `craft-versions/` and `craft-versions-time/`, each with `transcript.txt`, `app_<feature>_<platform>.png`, and `gallery_<feature>_<platform>.png`.

Under the table, the Craft size panel shows six line charts of the release metrics in `src/fixtures/releases/`, eleven releases from 2.0.0 to 2.9.0: Words, Lines of code, Tests, Total lines, Total words, and Skill words with its skill picker. Check it against the Craft size panel of `design/pages/craft-versions/default.html`: the six charts in that order, each readout at 2.9.0, the y-axis labels, the first and newest version under each plot, and the picker on `rules`. The fixture values match the gallery's, so the charts look the same. `/versions?skill=<name>` charts that skill; the picker lists the skills of 2.9.0 by words, then `launch`, which 2.6.0 removed. Pointing at a plot moves its readout to the nearest release, as the Hover state of `design/components/line-chart.html` shows; `e2e/craft-size.spec.ts` tests it.

The empty, error, and skipped-files states (`design/pages/craft-versions/empty.html`, `error.html`, `skipped-files.html`) are driven by `states.mjs`, and so are the Craft size states (`size-empty.html`, `size-error.html`, `size-skipped-files.html`, `size-no-tests.html`): see `features/projects-states.md`.
