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
import {
  Ticket,
  type Readers,
  type ReleaseRead,
  type SessionRead,
} from "./readers";
import { parseReleaseMetrics, type ReleaseMetrics } from "./release-metrics";
import { SessionMetadata } from "./session-metadata";

export const BUCKET = "craft-transcripts";
const METADATA = /\/sessions\/[^/]+\/metadata\.json$/;
/** The folder of craft's release metrics in the bucket. */
const RELEASES = "vanoostrum/craft/releases/";
const RELEASE = /^vanoostrum\/craft\/releases\/v\d+\.\d+\.\d+\/metrics\.json$/;
const FETCHES_AT_ONCE = 10;
const LINEAR_CHUNK = 50;

/** The live readers: the transcript bucket and Linear, at the base URLs of the settings. */
export function liveReaders(settings: ConsoleSettings): Readers {
  const objects = `${settings.gcsUrl}/storage/v1/b/${BUCKET}/o`;
  const auth = gcsAuth(settings);
  return {
    sessions: bucketReader(objects, auth),
    releases: releaseReader(objects, auth),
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

/** The names of the objects under `prefix` that match `pattern`, over every page of the listing. */
async function listNames(
  objects: string,
  headers: Record<string, string>,
  prefix: string,
  pattern: RegExp,
): Promise<string[]> {
  const names: string[] = [];
  let pageToken: string | undefined;
  do {
    const query = new URLSearchParams({ fields: "items(name),nextPageToken" });
    if (prefix) query.set("prefix", prefix);
    if (pageToken) query.set("pageToken", pageToken);
    const page = await answerOf(
      "bucket",
      await getOk(`${objects}?${query}`, headers),
      ListingPage,
    );
    for (const item of page.items ?? [])
      if (pattern.test(item.name)) names.push(item.name);
    pageToken = page.nextPageToken;
  } while (pageToken);
  return names;
}

/**
 * Fetch the body of each name, `FETCHES_AT_ONCE` at a time, and hand it to
 * `take` with its index. A failed fetch does not stop the others: once all
 * are done, the first failure is thrown. An error that is not a ReadError,
 * such as one from `take`, is thrown at once.
 */
async function fetchEach(
  objects: string,
  headers: Record<string, string>,
  names: readonly string[],
  take: (body: string, index: number) => void,
): Promise<void> {
  const failures: ReadError[] = [];
  let next = 0;
  const worker = async () => {
    while (next < names.length) {
      const index = next++;
      const url = `${objects}/${encodeURIComponent(names[index])}?alt=media`;
      let body: string;
      try {
        body = await (await getOk(url, headers)).text();
      } catch (error) {
        failures.push(readError("bucket", error));
        continue;
      }
      take(body, index);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(FETCHES_AT_ONCE, names.length) }, worker),
  );
  if (failures.length > 0) throw failures[0];
}

/** A bucket read: the ReadError of a credential, a fetch, or an answer. Every other error is thrown again. */
async function bucketRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof CredentialError)
      throw new ReadError("bucket", error.message);
    throw readError("bucket", error);
  }
}

function bucketReader(
  objects: string,
  auth: () => Promise<Record<string, string>>,
): Readers["sessions"] {
  return {
    sessions: () =>
      bucketRead(async () => {
        const headers = await auth();
        const names = await listNames(objects, headers, "", METADATA);
        const bodies = new Array<string>(names.length);
        await fetchEach(objects, headers, names, (body, index) => {
          bodies[index] = body;
        });
        const read: SessionRead = { sessions: [], unreadable: [] };
        names.forEach((name, index) => {
          const session = parseSession(bodies[index]);
          if (session) read.sessions.push(session);
          else read.unreadable.push(name);
        });
        return read;
      }),
  };
}

function parseSession(body: string): SessionMetadata | undefined {
  const parsed = SessionMetadata.safeParse(parseJson(body));
  return parsed.success ? parsed.data : undefined;
}

/**
 * Each release metrics file that parsed, by its object URL, for the life of
 * the server: a release never changes its metrics (ADR 0002). A file that
 * does not parse, and a failed fetch, are not kept.
 */
const keptReleases = new Map<string, ReleaseMetrics>();

function releaseReader(
  objects: string,
  auth: () => Promise<Record<string, string>>,
): Readers["releases"] {
  const urlOf = (name: string) => `${objects}/${name}`;
  return {
    releases: () =>
      bucketRead(async () => {
        const headers = await auth();
        const names = await listNames(objects, headers, RELEASES, RELEASE);
        const unreadable = new Set<string>();
        const missing = names.filter((name) => !keptReleases.has(urlOf(name)));
        await fetchEach(objects, headers, missing, (body, index) => {
          const release = parseReleaseMetrics(body);
          if (release) keptReleases.set(urlOf(missing[index]), release);
          else unreadable.add(missing[index]);
        });
        const read: ReleaseRead = { releases: [], unreadable: [] };
        for (const name of names)
          if (unreadable.has(name)) read.unreadable.push(name);
          else read.releases.push(keptReleases.get(urlOf(name))!);
        return read;
      }),
  };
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
