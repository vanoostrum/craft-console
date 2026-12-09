import "server-only";
import { z } from "zod";
import { briefOf } from "./brief";
import type { ConsoleSettings } from "./console-data";
import { gcsAuth, CredentialError } from "./gcs-credentials";
import { parseJson } from "./parse-json";
import {
  httpReason,
  ReadError,
  readError,
  type ReadSource,
} from "./read-error";
import { Ticket, type Readers, type SessionRead } from "./readers";
import { SessionMetadata } from "./session-metadata";

export const BUCKET = "craft-transcripts";
const METADATA = /\/sessions\/[^/]+\/metadata\.json$/;
const FETCHES_AT_ONCE = 10;
const LINEAR_CHUNK = 50;

/** The live readers: the transcript bucket and Linear, at the base URLs of the settings. */
export function liveReaders(settings: ConsoleSettings): Readers {
  return {
    sessions: bucketReader(settings.gcsUrl, gcsAuth(settings)),
    tickets: linearReader(settings.linearUrl, settings.linearApiKey),
  };
}

/**
 * The body of `response`, parsed with `schema`. A body that is not JSON, or
 * that fails the schema, gives the reason "unexpected answer".
 */
async function answerOf<T>(
  source: ReadSource,
  response: Response,
  schema: z.ZodType<T>,
): Promise<T> {
  const answer = schema.safeParse(parseJson(await response.text()));
  if (!answer.success) throw new ReadError(source, "unexpected answer");
  return answer.data;
}

async function getOk(url: string, headers: Record<string, string>) {
  const response = await fetch(url, { headers, cache: "no-store" });
  if (!response.ok) throw new ReadError("bucket", httpReason(response));
  return response;
}

/** One page of the bucket listing. */
const ListingPage = z.object({
  items: z.array(z.object({ name: z.string() })).optional(),
  nextPageToken: z.string().optional(),
});

function bucketReader(
  base: string,
  auth: () => Promise<Record<string, string>>,
): Readers["sessions"] {
  const objects = `${base}/storage/v1/b/${BUCKET}/o`;

  async function list(headers: Record<string, string>): Promise<string[]> {
    const names: string[] = [];
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({
        fields: "items(name),nextPageToken",
      });
      if (pageToken) query.set("pageToken", pageToken);
      const page = await answerOf(
        "bucket",
        await getOk(`${objects}?${query}`, headers),
        ListingPage,
      );
      for (const item of page.items ?? [])
        if (METADATA.test(item.name)) names.push(item.name);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return names;
  }

  return {
    async sessions() {
      try {
        const headers = await auth();
        const names = await list(headers);
        const bodies = new Array<string>(names.length);
        let next = 0;
        const worker = async () => {
          while (next < names.length) {
            const index = next++;
            const url = `${objects}/${encodeURIComponent(names[index])}?alt=media`;
            bodies[index] = await (await getOk(url, headers)).text();
          }
        };
        await Promise.all(
          Array.from(
            { length: Math.min(FETCHES_AT_ONCE, names.length) },
            worker,
          ),
        );
        const read: SessionRead = { sessions: [], unreadable: [] };
        names.forEach((name, index) => {
          const session = parseSession(bodies[index]);
          if (session) read.sessions.push(session);
          else read.unreadable.push(name);
        });
        return read;
      } catch (error) {
        if (error instanceof CredentialError)
          throw new ReadError("bucket", error.message);
        throw readError("bucket", error);
      }
    },
  };
}

function parseSession(body: string): SessionMetadata | undefined {
  const parsed = SessionMetadata.safeParse(parseJson(body));
  return parsed.success ? parsed.data : undefined;
}

const ISSUE_FIELDS =
  "title description state { name type } project { name url } projectMilestone { name } parent { identifier }";

/** A Linear issue of the answer, as the fields of its `Ticket`, without the key. */
const LinearIssue = z
  .object({
    title: z.string(),
    description: z.string().nullable(),
    state: z.object({ name: z.string(), type: z.string() }),
    project: z.object({ name: z.string(), url: z.string() }).nullable(),
    projectMilestone: z.object({ name: z.string() }).nullable(),
    parent: z.object({ identifier: z.string() }).nullable(),
  })
  .transform(({ title, description, state, project, ...links }) => ({
    title,
    state: state.name,
    stateType: state.type,
    project: project && project.name,
    projectUrl: project && project.url,
    milestone: links.projectMilestone && links.projectMilestone.name,
    parent: links.parent && links.parent.identifier,
    brief: briefOf(title, description),
  }));

/** The envelope of a Linear GraphQL answer. Each alias holds an issue, or null for a key that Linear does not find. */
const GraphQLAnswer = z.object({
  data: z.record(z.string(), z.unknown()).nullish(),
  errors: z
    .array(
      z.object({
        message: z.string(),
        path: z.array(z.union([z.string(), z.number()])).optional(),
      }),
    )
    .optional(),
});

type GraphQLAnswer = z.infer<typeof GraphQLAnswer>;

/** The query with one aliased `issue(id:)` per alias. */
function issueQuery(aliases: string[]): string {
  const variables = aliases.map((a) => `$${a}: String!`).join(", ");
  const issues = aliases
    .map((a) => `${a}: issue(id: $${a}) { ${ISSUE_FIELDS} }`)
    .join(" ");
  return `query(${variables}) { ${issues} }`;
}

/**
 * The aliases of the errors that are "Entity not found". Any other error
 * throws its message, and no error at all throws "no data in the answer".
 */
function notFoundAliases(
  errors: NonNullable<GraphQLAnswer["errors"]>,
  aliases: string[],
): Set<string> {
  const notFound = new Set<string>();
  for (const error of errors) {
    const alias = error.path?.[0];
    if (
      !error.message.startsWith("Entity not found") ||
      typeof alias !== "string" ||
      !aliases.includes(alias)
    )
      throw new ReadError("linear", error.message);
    notFound.add(alias);
  }
  if (notFound.size === 0)
    throw new ReadError("linear", "no data in the answer");
  return notFound;
}

function linearReader(
  base: string,
  apiKey: string | undefined,
): Readers["tickets"] {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(apiKey ? { Authorization: apiKey } : {}),
  };

  /** Ask Linear for `keys`, one alias per key, and parse the answer. */
  async function postQuery(
    keys: string[],
    aliases: string[],
  ): Promise<GraphQLAnswer> {
    const response = await fetch(`${base}/graphql`, {
      method: "POST",
      headers,
      cache: "no-store",
      body: JSON.stringify({
        query: issueQuery(aliases),
        variables: Object.fromEntries(aliases.map((a, i) => [a, keys[i]])),
      }),
    });
    if (!response.ok) throw new ReadError("linear", httpReason(response));
    return answerOf("linear", response, GraphQLAnswer);
  }

  /** One aliased `issue(id:)` per key. Unknown keys are sent again without, until none is left. */
  async function chunk(keys: string[]): Promise<Ticket[]> {
    let asked = keys;
    while (asked.length) {
      const aliases = asked.map((_, i) => `k${i}`);
      const { data, errors = [] } = await postQuery(asked, aliases);
      if (errors.length === 0 && data)
        return asked.map((key, i) => toTicket(key, data[aliases[i]]));
      const notFound = notFoundAliases(errors, aliases);
      asked = asked.filter((_, i) => !notFound.has(aliases[i]));
    }
    return [];
  }

  return {
    async tickets(keys) {
      try {
        const found: Ticket[] = [];
        for (let i = 0; i < keys.length; i += LINEAR_CHUNK)
          found.push(...(await chunk(keys.slice(i, i + LINEAR_CHUNK))));
        return found;
      } catch (error) {
        throw readError("linear", error);
      }
    },
  };
}

/** The ticket of `key` from its issue in the answer. An issue that fails its schema throws "unexpected answer for <key>". */
function toTicket(key: string, value: unknown): Ticket {
  const issue = LinearIssue.safeParse(value);
  const ticket = Ticket.safeParse(
    issue.success ? { key, ...issue.data } : undefined,
  );
  if (!ticket.success)
    throw new ReadError("linear", `unexpected answer for ${key}`);
  return ticket.data;
}
