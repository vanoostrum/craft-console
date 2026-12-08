// Checks of an app page that `drive.mjs` and `states.mjs` share.

/**
 * No page shows when the app read the data. Counts the `.read-at` elements and
 * each "Read at" in the text of `body`, and returns a failure line when the
 * count is not 0, with the count for the transcript.
 */
export async function readAtLines(tab, where) {
  const count =
    (await tab.locator(".read-at").count()) +
    (await tab.locator("body").innerText()).split("Read at").length -
    1;
  return {
    count,
    failures: count > 0 ? [`${where}: has a "Read at" line`] : [],
  };
}
