import { describe, expect, it } from "vitest";
import { errorNotice } from "./error-notice";

/** The notice copy of design/pages/error/no-id.html after the bold lead. */
const NO_ID_NOTICE =
  "Try again. If the error stays, check the Console's settings and its server log.";

describe("errorNotice", () => {
  // No request reaches these errors: a server error always has a string digest.
  it.each([
    ["an Error with no digest", new Error("boom")],
    [
      "an Error with a digest that is not a string",
      Object.assign(new Error("boom"), { digest: 42 }),
    ],
    ["a thrown value that is not an Error", "boom"],
    ["a thrown undefined", undefined],
  ])("leaves out the id sentence for %s", (_, error) => {
    const notice = errorNotice(error);
    expect(notice).toBe(NO_ID_NOTICE);
    expect(notice).not.toContain("undefined");
  });

  it("adds the id sentence only for an Error with a string digest", () => {
    const error = Object.assign(new Error("boom"), { digest: "2853104117" });
    expect(errorNotice(error)).toBe(`${NO_ID_NOTICE} Error id: 2853104117.`);
  });
});
