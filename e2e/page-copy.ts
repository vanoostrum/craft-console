// The expected copy that the e2e tests and the verify scripts in
// .claude/skills/verify/scripts/ both check: row labels, link labels, phase
// bar titles, text markers, the missing-cost note, the error page, and the
// fold button names. Written by hand, not imported from `src/`.
// tests/repo/expected-copy.spec.ts fails when a verify script holds its own
// copy of a value here, or of the pattern of a RegExp here.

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

/** The note a page shows when the fixtures use a model that the price table lacks. */
export const MISSING_COST_NOTE = `${MISSING_COST_START}: claude-opus-6 is not in the price table. Its tokens are left out of the cost.`;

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

/** The milestone row of the NapTime project page, with a fold button. */
export const NAP_TIME_MILESTONE = "Sample app v1: Reports";

/** The plan row of the NapTime project page, with a fold button. */
export const NAP_TIME_PLAN = "Plan: Sample app v1";

/** The name of the button that folds the group row `row`. */
export const foldLabel = (row: string) => `Fold ${row}`;

/** The name of the button that opens the folded group row `row`. */
export const openLabel = (row: string) => `Open ${row}`;
