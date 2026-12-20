// The expected copy that the e2e tests and the verify scripts in
// .claude/skills/verify/scripts/ both check: row labels, link labels, phase
// bar titles, and text markers. Written by hand, not imported from `src/`.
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
