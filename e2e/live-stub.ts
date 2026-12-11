// A local stand-in for the GCS JSON API and the Linear GraphQL API, with
// recorded, synthetic answers. The live e2e tests point the app at it with
// CONSOLE_GCS_URL and CONSOLE_LINEAR_URL. Never copy real data here: the
// repository is public.
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { startApp, type App } from "./app-server.ts";

const BUCKET_PATH = "/storage/v1/b/craft-transcripts/o";

export type Ticket = {
  identifier: string;
  title: string;
  description: string | null;
  state: { name: string; type: string };
  project: { name: string; url: string } | null;
  projectMilestone: { name: string } | null;
  parent: { identifier: string } | null;
};

export type Scenario = {
  /** The pages of the bucket listing, each a list of object names. */
  pages: string[][];
  /** The body of each object, by name. A number answers with that HTTP status. */
  files: Record<string, string | number>;
  /** The tickets Linear finds, by the key asked for. */
  tickets: Record<string, Ticket>;
  /** Answer every listing request with this HTTP status. */
  listStatus?: number;
  /** Answer each listing request with one of these prefixes with its HTTP status. */
  prefixStatus?: Record<string, number>;
  /** Answer every Linear request with this HTTP status. */
  linearStatus?: number;
  /** Answer every listing request with status 200 and this raw body. */
  listBody?: string;
  /** Answer every Linear request with status 200 and this raw body. */
  linearBody?: string;
};

export type SeenRequest = {
  api: "gcs" | "linear";
  path: string;
  authorization: string | undefined;
  /** For Linear: the keys asked for. */
  keys?: string[];
};

/** A stored session. Its segments default to none: no cost and no craft time. */
export function session(
  repo: string,
  id: string,
  tickets: string[],
  segments: unknown[] = [],
) {
  return {
    path: `${repo}/sessions/${id}/metadata.json`,
    body: JSON.stringify({
      repo,
      branch: "main",
      session_id: id,
      tickets,
      segments,
      event: "Stop",
      uploaded_at: "2026-11-01T10:00:00Z",
      some_future_field: true,
    }),
  };
}

export function ticket(identifier: string): Ticket {
  return {
    identifier,
    title: `Synthetic ticket ${identifier}`,
    description: `A synthetic ticket, ${identifier}.`,
    state: { name: "Done", type: "completed" },
    project: {
      name: "Synthetic project",
      url: "https://linear.app/example/project/synthetic",
    },
    projectMilestone: null,
    parent: null,
  };
}

/** A scenario from sessions, all in one listing page, with the transcript files next to them. */
export function scenario(
  sessions: { path: string; body: string }[],
  keys: string[],
): Scenario {
  const names = sessions.flatMap((s) => [
    s.path,
    s.path.replace("metadata.json", "session.jsonl.gz"),
  ]);
  return {
    pages: [names],
    files: Object.fromEntries(sessions.map((s) => [s.path, s.body])),
    tickets: Object.fromEntries(keys.map((key) => [key, ticket(key)])),
  };
}

/** The release metrics folder of craft, as the live release reader lists it. */
export const RELEASES = "vanoostrum/craft/releases/";

const size = (lines: number, words: number) => ({ files: 1, lines, words });

/**
 * The stored release metrics of `version`: `value` lines and words in every
 * category and in total, `value` words of the skill `rules`, and `value`
 * tests. `over` replaces top-level fields, such as `tests: null`.
 */
export function release(
  version: string,
  value: number,
  over: Record<string, unknown> = {},
) {
  const categories = [
    "lock",
    "python_tests",
    "python",
    "bash",
    "skill_text",
    "evals",
    "docs",
    "config",
    "other",
  ];
  return {
    path: `${RELEASES}v${version}/metrics.json`,
    body: JSON.stringify({
      format: 1,
      version,
      commit: "0123456789abcdef0123456789abcdef01234567",
      released_at: "2026-11-01T10:00:00Z",
      total: size(value, value),
      categories: Object.fromEntries(
        categories.map((name) => [name, size(value, value)]),
      ),
      skills: { rules: size(value, value) },
      tests: value,
      tests_error: null,
      some_future_field: true,
      ...over,
    }),
  };
}

/**
 * The scenario with these stored files added: each new name joins the first
 * listing page, and its body goes into the files, in place of the body of a
 * name that is already there. A number answers the fetch with that HTTP status.
 */
export function withFiles(
  base: Scenario,
  files: Record<string, string | number>,
): Scenario {
  const [first = [], ...rest] = base.pages;
  const listed = new Set(base.pages.flat());
  const added = Object.keys(files).filter((name) => !listed.has(name));
  return {
    ...base,
    pages: [[...first, ...added], ...rest],
    files: { ...base.files, ...files },
  };
}

/** The scenario with these releases stored. */
export function withReleases(
  base: Scenario,
  releases: { path: string; body: string }[],
): Scenario {
  return withFiles(
    base,
    Object.fromEntries(releases.map((r) => [r.path, r.body])),
  );
}

const EMPTY: Scenario = { pages: [[]], files: {}, tickets: {} };

/** The part of a Linear GraphQL request body that the stub answers from. */
const LinearBody = z.object({ variables: z.record(z.string(), z.string()) });

type Reply = (status: number, json: unknown) => void;

const STATUS_TEXT: Record<number, string> = {
  400: "Bad Request",
  403: "Forbidden",
  404: "Not Found",
  500: "Internal Server Error",
};

export class LiveStub {
  private scenario: Scenario;
  private seen: SeenRequest[] = [];
  private server!: Server;

  /** A stub that answers from `scenario`, or from an empty bucket and Linear. */
  constructor(scenario: Scenario = EMPTY) {
    this.scenario = scenario;
  }

  /** Answer every request from now on from `scenario`. */
  answer(scenario: Scenario): void {
    this.scenario = scenario;
  }

  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const url = new URL(req.url ?? "/", "http://stub");
        const reply: Reply = (status, json) => {
          res.writeHead(status, STATUS_TEXT[status] ?? "OK", {
            "content-type": "application/json",
          });
          res.end(typeof json === "string" ? json : JSON.stringify(json));
        };
        if (url.pathname === "/graphql")
          return this.linear(req.headers.authorization, body, reply);
        this.seen.push({
          api: "gcs",
          path: url.pathname + url.search,
          authorization: req.headers.authorization,
        });
        if (url.pathname === BUCKET_PATH) return this.list(url, reply);
        if (url.pathname.startsWith(BUCKET_PATH + "/")) {
          const name = decodeURIComponent(
            url.pathname.slice(BUCKET_PATH.length + 1),
          );
          const file = this.scenario.files[name];
          if (file === undefined) return reply(404, { error: "not found" });
          if (typeof file === "number") return reply(file, { error: "no" });
          return reply(200, file);
        }
        reply(404, { error: "unknown path" });
      });
    });
    await new Promise<void>((done) => this.server.listen(0, "127.0.0.1", done));
  }

  stop(): Promise<void> {
    return new Promise((done) => this.server.close(() => done()));
  }

  /** The requests the stub got, of one API, or of both when `api` is left out. */
  reads(api?: "gcs" | "linear"): SeenRequest[] {
    return this.seen.filter((r) => api === undefined || r.api === api);
  }

  private list(url: URL, reply: Reply) {
    const prefix = url.searchParams.get("prefix") ?? "";
    const status =
      this.scenario.listStatus ?? this.scenario.prefixStatus?.[prefix];
    if (status) return reply(status, { error: "refused" });
    if (this.scenario.listBody !== undefined)
      return reply(200, this.scenario.listBody);
    const index = Number(url.searchParams.get("pageToken") ?? "0");
    // As GCS does: only the names under the prefix.
    const pages = this.scenario.pages.map((names) =>
      names.filter((name) => name.startsWith(prefix)),
    );
    reply(200, {
      kind: "storage#objects",
      ...(index + 1 < pages.length ? { nextPageToken: String(index + 1) } : {}),
      ...(pages[index].length
        ? { items: pages[index].map((name) => ({ name })) }
        : {}),
    });
  }

  /** Answers as the real API does: an unknown key gives `data: null` and an error per unknown alias. */
  private linear(
    authorization: string | undefined,
    body: string,
    reply: Reply,
  ) {
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return reply(400, {
        errors: [{ message: "The Linear request body is not JSON." }],
      });
    }
    const parsed = LinearBody.safeParse(json);
    if (!parsed.success)
      return reply(400, {
        errors: [{ message: "The Linear request body has no variables map." }],
      });
    const { variables } = parsed.data;
    this.seen.push({
      api: "linear",
      path: "/graphql",
      authorization,
      keys: Object.values(variables),
    });
    if (this.scenario.linearStatus)
      return reply(this.scenario.linearStatus, {
        errors: [{ message: "refused" }],
      });
    if (this.scenario.linearBody !== undefined)
      return reply(200, this.scenario.linearBody);
    const missing = Object.entries(variables).filter(
      ([, key]) => !this.scenario.tickets[key],
    );
    if (missing.length)
      return reply(200, {
        errors: missing.map(([alias]) => ({
          message: "Entity not found: Issue",
          path: [alias],
          extensions: { code: "INPUT_ERROR", statusCode: 400 },
        })),
        data: null,
      });
    reply(200, {
      data: Object.fromEntries(
        Object.entries(variables).map(([alias, key]) => [
          alias,
          this.scenario.tickets[key],
        ]),
      ),
    });
  }
}

/**
 * Start the built app on CONSOLE_DATA=live against the stub, on a free port,
 * with every credential blank and an empty HOME, so no credential of the
 * machine that runs the tests reaches the stub.
 */
export function startLiveApp(
  stub: LiveStub,
  env: Record<string, string> = {},
): Promise<App> {
  return startApp(
    "live app",
    ["--conditions=react-server", "scripts/start.ts"],
    {
      CONSOLE_DATA: "live",
      CONSOLE_GCS_URL: stub.url,
      CONSOLE_LINEAR_URL: stub.url,
      LINEAR_API_KEY: "",
      GCS_CREDENTIALS_JSON: "",
      GOOGLE_APPLICATION_CREDENTIALS: "",
      HOME: mkdtempSync(join(tmpdir(), "console-home-")),
      ...env,
    },
  );
}
