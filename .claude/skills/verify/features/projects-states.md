# Projects and Craft versions states on live data (`CONSOLE_DATA=live`)

The four states of the Projects page (`/`) and the Craft versions page (`/versions`) on live data, each against the synthetic stub of the bucket and Linear in `e2e/live-stub.ts`:

| State         | Stub answer                                 | Gallery page                               |
| ------------- | ------------------------------------------- | ------------------------------------------ |
| default       | sessions and tickets                        | `design/pages/projects/default.html`       |
| empty         | an empty listing                            | `design/pages/projects/empty.html`         |
| error         | the listing answers 403                     | `design/pages/projects/error.html`         |
| skipped files | two `metadata.json` files that do not parse | `design/pages/projects/skipped-files.html` |

The stub also holds eleven synthetic release metrics files, so each of these states shows the Craft size panel's charts on `/versions`. The error state fails only the session listing. Then the Craft size panel of `/versions` has four states of its own, on the stub, each compared with `design/pages/craft-versions/<state>.html`:

| State              | Stub answer                                    |
| ------------------ | ---------------------------------------------- |
| size-empty         | no release metrics                             |
| size-error         | the release listing answers 403                |
| size-skipped-files | one `metrics.json` that does not parse         |
| size-no-tests      | a release without a test count: a gap in Tests |

Recipe: `$V drive` runs `states.mjs` after the fixture pages. It needs a built app. For each state it starts a fresh app, opens both pages, saves `app_<page>_<state>_<platform>.png` and `gallery_<page>_<gallery page>_<platform>.png` for desktop and mobile in `<page>-<state>/`, and fails when the state's element is missing, the page shows a "Read at" line, or the page scrolls sideways.

A size state opens only `/versions`, and saves its evidence in `craft-versions-<state>/`. On `/versions`, each state compares with `design/pages/craft-versions/<state>.html`, except the default state: the stub sessions have no segments, so no craft version has finished a ticket, and the page shows the line of `empty.html`. With skipped files, the notice sits above that line, not above a grid.

The stub release metrics have the same value in every category, so the charts' lines differ from the gallery's: compare the panel's layout, readouts, axes, notices, and the gap. The stub sessions have no segments, so cost shows `€0.00`, the time columns show `—`, and the phase bars are empty. Compare everything else with the gallery page: the columns, the top bar with Shade by, the notices, the error line, and the empty row.
