import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { LiveStub, session, ticket, type Scenario } from "../../e2e/live-stub";
import { consoleSettings } from "./console-data";
import { liveReaders } from "./live-readers";
import { ReadError } from "./read-error";

// The Projects page shows only ticket counts, so no request reaches the ticket
// fields yet. This checks each field that the live TicketReader returns.

/** One ticket with every field set, asked for by an old key, and one plain ticket. */
const TICKETS: Scenario = {
  pages: [[]],
  files: {},
  tickets: {
    "OLD-7": {
      identifier: "NEW-7",
      title: "Plan: Synthetic title",
      description:
        "See [Brief: Synthetic](https://linear.app/example/document/brief-synthetic-0123456789ab).",
      state: { name: "In Review", type: "started" },
      project: {
        name: "Synthetic project",
        url: "https://linear.app/example/project/synthetic-other",
      },
      projectMilestone: { name: "Synthetic milestone" },
      parent: { identifier: "NEW-1" },
    },
    "NEW-8": ticket("NEW-8"),
  },
};

const stub = new LiveStub(TICKETS);
beforeAll(() => stub.start());
afterAll(() => stub.stop());
afterEach(() => {
  stub.answer(TICKETS);
  vi.unstubAllGlobals();
});

/** The live readers against the stub, with no credential and an empty HOME. */
const readers = () =>
  liveReaders(
    consoleSettings({
      CONSOLE_DATA: "live",
      CONSOLE_GCS_URL: stub.url,
      CONSOLE_LINEAR_URL: stub.url,
      HOME: mkdtempSync(join(tmpdir(), "live-readers-home-")),
    }),
  );

/** The error a read throws. Fails the test when the read does not throw. */
async function failure(read: Promise<unknown>): Promise<unknown> {
  try {
    await read;
  } catch (error) {
    return error;
  }
  throw new Error("expected the read to fail");
}

describe("live TicketReader", () => {
  it("returns each field from Linear, with the key asked for, and the brief a plan ticket links", async () => {
    expect(await readers().tickets.tickets(["OLD-7", "NEW-8"])).toEqual([
      {
        key: "OLD-7",
        title: "Plan: Synthetic title",
        state: "In Review",
        stateType: "started",
        project: "Synthetic project",
        projectUrl: "https://linear.app/example/project/synthetic-other",
        milestone: "Synthetic milestone",
        parent: "NEW-1",
        brief:
          "https://linear.app/example/document/brief-synthetic-0123456789ab",
      },
      {
        key: "NEW-8",
        title: "Synthetic ticket NEW-8",
        state: "Done",
        stateType: "completed",
        project: "Synthetic project",
        projectUrl: "https://linear.app/example/project/synthetic",
        milestone: null,
        parent: null,
        brief: null,
      },
    ]);
  });

  it("asks again without a key that Linear does not find, and returns the other tickets", async () => {
    const tickets = await readers().tickets.tickets(["NEW-8", "GONE-1"]);
    expect(tickets.map((t) => t.key)).toEqual(["NEW-8"]);
    expect(
      stub
        .reads("linear")
        .slice(-2)
        .map((r) => r.keys),
    ).toEqual([["NEW-8", "GONE-1"], ["NEW-8"]]);
  });

  it("returns no tickets when Linear finds none of the keys", async () => {
    expect(await readers().tickets.tickets(["GONE-1", "GONE-2"])).toEqual([]);
  });

  it("gives the message of a GraphQL error that is not Entity not found", async () => {
    stub.answer({
      ...TICKETS,
      linearBody: JSON.stringify({
        data: null,
        errors: [{ message: "Rate limit exceeded" }],
      }),
    });
    expect(await failure(readers().tickets.tickets(["NEW-8"]))).toEqual(
      new ReadError("linear", "Rate limit exceeded"),
    );
  });

  it("gives no data in the answer for data: null with no errors", async () => {
    stub.answer({ ...TICKETS, linearBody: JSON.stringify({ data: null }) });
    expect(await failure(readers().tickets.tickets(["NEW-8"]))).toEqual(
      new ReadError("linear", "no data in the answer"),
    );
  });

  it("gives unexpected answer for the key of an issue that fails its schema", async () => {
    stub.answer({
      ...TICKETS,
      linearBody: JSON.stringify({
        data: { k0: { ...ticket("NEW-8"), state: { name: "Done" } } },
      }),
    });
    expect(await failure(readers().tickets.tickets(["NEW-8"]))).toEqual(
      new ReadError("linear", "unexpected answer for NEW-8"),
    );
  });

  it.each([
    ["is not JSON", "<html>proxy error</html>"],
    ["fails its schema", JSON.stringify({ data: "none", errors: "none" })],
  ])("gives unexpected answer for an answer that %s", async (_, body) => {
    stub.answer({ ...TICKETS, linearBody: body });
    expect(await failure(readers().tickets.tickets(["NEW-8"]))).toEqual(
      new ReadError("linear", "unexpected answer"),
    );
  });

  it("throws a bug in the read again, not as a ReadError", async () => {
    const bug = new TypeError("Cannot read properties of undefined");
    vi.stubGlobal("fetch", async () => {
      throw bug;
    });
    expect(await failure(readers().tickets.tickets(["NEW-8"]))).toBe(bug);
  });
});

describe("live SessionReader", () => {
  const alpha = session("vanoostrum/alpha", "a1", ["ALP-1"]);
  const beta = session("vanoostrum/beta", "b1", ["BET-1"]);
  const broken = "vanoostrum/beta/sessions/b2/metadata.json";

  it("reads every listing page, keeps only session files, and lists the unreadable ones", async () => {
    stub.answer({
      ...TICKETS,
      pages: [
        [alpha.path, "vanoostrum/alpha/sessions/a1/session.jsonl.gz"],
        [beta.path, broken],
      ],
      files: {
        [alpha.path]: alpha.body,
        [beta.path]: beta.body,
        [broken]: "{",
      },
    });
    const read = await readers().sessions.sessions();
    expect(read.sessions.map((s) => s.session_id)).toEqual(["a1", "b1"]);
    expect(read.unreadable).toEqual([broken]);
  });

  it("gives the fixed reason of a credential failure, before any bucket request", async () => {
    const before = stub.reads("gcs").length;
    const reader = liveReaders(
      consoleSettings({
        CONSOLE_GCS_URL: stub.url,
        GCS_CREDENTIALS_JSON: "not a key",
      }),
    );
    expect(await failure(reader.sessions.sessions())).toEqual(
      new ReadError(
        "bucket",
        "GCS_CREDENTIALS_JSON is not a valid service account key",
      ),
    );
    expect(stub.reads("gcs")).toHaveLength(before);
  });

  it("gives the status of a refused listing", async () => {
    stub.answer({ ...TICKETS, listStatus: 403 });
    expect(await failure(readers().sessions.sessions())).toEqual(
      new ReadError("bucket", "403 Forbidden"),
    );
  });

  it.each([
    ["is not JSON", "<html>proxy error</html>"],
    ["fails its schema", JSON.stringify({ items: [{ name: 7 }] })],
  ])("gives unexpected answer for a listing page that %s", async (_, body) => {
    stub.answer({ ...TICKETS, listBody: body });
    expect(await failure(readers().sessions.sessions())).toEqual(
      new ReadError("bucket", "unexpected answer"),
    );
  });
});
