import { describe, expect, it } from "vitest";
import { ReadError, readError } from "./read-error";

describe("readError", () => {
  it("returns a ReadError as it is", () => {
    const error = new ReadError("linear", "403 Forbidden");
    expect(readError("bucket", error)).toBe(error);
  });

  it("gives the cause message of a fetch network failure", () => {
    const error = new TypeError("fetch failed", {
      cause: new Error("connect ECONNREFUSED 127.0.0.1:9"),
    });
    expect(readError("bucket", error)).toEqual(
      new ReadError("bucket", "connect ECONNREFUSED 127.0.0.1:9"),
    );
  });

  it("gives the error's own message for a fetch failure with no cause message", () => {
    expect(readError("linear", new TypeError("fetch failed"))).toEqual(
      new ReadError("linear", "fetch failed"),
    );
  });

  it("gives the cause message of a body cut off while it is read", () => {
    const error = new TypeError("terminated", {
      cause: new Error("other side closed"),
    });
    const read = readError("bucket", error);
    expect(read).toBeInstanceOf(ReadError);
    expect(read.reason).toBe("other side closed");
  });

  it.each([
    ["a plain Error", new Error("a bug")],
    ["a TypeError that is not a network failure", new TypeError("x is null")],
    ["a value that is not an Error", "a string"],
  ])("throws %s again", (_, error) => {
    let thrown: unknown;
    try {
      readError("bucket", error);
    } catch (caught) {
      thrown = caught;
    }
    expect(thrown).toBe(error);
  });
});
