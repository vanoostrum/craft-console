import { describe, expect, it } from "vitest";
import { attributedSegments } from "./attribution";
import { segment, session, ticket } from "./test-builders";

describe("attributedSegments", () => {
  const brief = "https://linear.app/example/document/brief-p-0123456789ab";
  const briefSegment = segment(null, 1000, { step: "brainstorm", brief });

  it("moves a brief segment to the plan in the repository with the most of its tickets' segments, the first by name on a tie", () => {
    const tickets = [
      ticket("A-1", { title: "Plan: P", brief }),
      ticket("A-2", { parent: "A-1" }),
      ticket("A-3", { parent: "A-1" }),
    ];
    const moved = attributedSegments(
      [
        session(null, [briefSegment]),
        session("o/b", [segment("A-2", 1)]),
        session("o/a", [segment("A-3", 1)]),
      ],
      tickets,
    );
    expect(moved[0]).toMatchObject({ repo: "o/a", ticket: "A-1" });
  });

  it("prefers the repository of the plan ticket's own segments", () => {
    const moved = attributedSegments(
      [
        session(null, [briefSegment]),
        session("o/a", [segment("A-2", 1), segment("A-2", 1)]),
        session("o/b", [segment("A-1", 1)]),
      ],
      [
        ticket("A-1", { title: "Plan: P", brief }),
        ticket("A-2", { parent: "A-1" }),
      ],
    );
    expect(moved[0]).toMatchObject({ repo: "o/b", ticket: "A-1" });
  });

  it("leaves a brief segment where it ran when its plan has no segments yet", () => {
    const moved = attributedSegments(
      [session(null, [briefSegment])],
      [ticket("A-1", { title: "Plan: P", brief })],
    );
    expect(moved[0]).toMatchObject({ repo: null, ticket: null });
  });

  it("moves a brief segment to a plan ticket outside a repository, also when the plan's tickets ran in one", () => {
    const moved = attributedSegments(
      [
        session("o/a", [briefSegment]),
        session(null, [segment("A-1", 1)]),
        session("o/b", [segment("A-2", 1), segment("A-2", 1)]),
      ],
      [
        ticket("A-1", { title: "Plan: P", brief }),
        ticket("A-2", { parent: "A-1" }),
      ],
    );
    expect(moved[0]).toMatchObject({ repo: null, ticket: "A-1" });
  });

  // On a tie, "outside a repository" sorts as its stored name, repoSlug(null).
  it.each([
    ["p/q", null],
    ["a/b", "a/b"],
  ] as const)(
    "breaks a tie between outside a repository and %s as %j",
    (repo, winner) => {
      const moved = attributedSegments(
        [
          session("o/x", [briefSegment]),
          session(null, [segment("A-1", 1)]),
          session(repo, [segment("A-1", 1)]),
        ],
        [ticket("A-1", { title: "Plan: P", brief })],
      );
      expect(moved[0]).toMatchObject({ repo: winner, ticket: "A-1" });
    },
  );
});
