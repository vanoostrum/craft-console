// The expected copy that the e2e tests and the verify scripts in
// .claude/skills/verify/scripts/ both check: row labels, link labels, phase
// bar titles, text markers, and the fold button names. Written by hand, not imported from `src/`.
// tests/repo/expected-copy.spec.ts fails when a verify script holds its own
// copy of a value here.

/** The project row and page of the sessions outside a repository. */
export const NO_REPOSITORY = "No repository";

/** The Craft versions row of the sessions without a known craft version. */
export const UNKNOWN_VERSION = "Unknown version";

/** The last row of a project grid. */
export const TOTAL = "Total";

/** The Shade by link that shades by cost. */
export const SHADE_BY_COST = "€ cost";

/** The Shade by link that shades by craft time. */
export const SHADE_BY_TIME = "craft time";

/** The phase bar title of a project with no cost. */
export const NO_COST = "no cost";

/** The phase bar title of a project with no craft time. */
export const NO_CRAFT_TIME = "no craft time";

/** The text of the line that no page shows: when the app read the data. */
export const READ_AT = "Read at";

/** The text that no page shows for a number it could not compute. */
export const NOT_A_NUMBER = "NaN";

/** The start of the note a page shows when a model is not in the price table. */
export const MISSING_COST_START = "* Some cost is missing";

/** The milestone row of the NapTime project page, with a fold button. */
export const NAP_TIME_MILESTONE = "Sample app v1: Reports";

/** The plan row of the NapTime project page, with a fold button. */
export const NAP_TIME_PLAN = "Plan: Sample app v1";

/** The name of the button that folds the group row `row`. */
export const foldLabel = (row: string) => `Fold ${row}`;

/** The name of the button that opens the folded group row `row`. */
export const openLabel = (row: string) => `Open ${row}`;
