import { z } from "zod";

/** The shape of `metadata.json`, as `upload_transcripts.py` in vanoostrum/craft writes it. */

const isoTime = z.iso.datetime({ offset: true });

const UsageCounts = z.object({
  input_tokens: z.number(),
  output_tokens: z.number(),
  cache_creation_input_tokens: z.number(),
  cache_read_input_tokens: z.number(),
});

/** Token counts per model name. */
export const Tokens = z.record(z.string(), UsageCounts);

const Subagent = z.object({
  agent_id: z.string(),
  role: z.string().nullable(),
  started_at: isoTime.nullable(),
  ended_at: isoTime.nullable(),
  tokens: Tokens,
});

const Segment = z.object({
  step: z.string().nullable(),
  ticket: z.string().nullable(),
  started_at: isoTime.nullable(),
  ended_at: isoTime.nullable(),
  tokens: Tokens,
  subagents: z.array(Subagent),
  // ADR 0005: optional, because sessions from before that craft release do not have them.
  craft_version: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  work_seconds: z.number().optional(),
  wait_seconds: z.number().optional(),
  /** For a `brainstorm` or `setup` segment: the URL of the brief it wrote. */
  brief: z.string().nullable().optional(),
});

export type Segment = z.infer<typeof Segment>;

/** The stored `repo` value of a session outside a repository, and its URL slug. The parsed `repo` is null. */
const NO_REPO = "no-repo";

/** The stored and URL form of a parsed `repo`: `no-repo` for null. */
export const repoSlug = (repo: string | null) => repo ?? NO_REPO;

/** Unknown fields are accepted and dropped at every level, such as `moved_from`. */
export const SessionMetadata = z.object({
  /** `<owner>/<repo>`, or null for a session outside a repository. */
  repo: z.string().transform((repo) => (repo === NO_REPO ? null : repo)),
  branch: z.string(),
  session_id: z.string(),
  tickets: z.array(z.string()),
  segments: z.array(Segment),
  event: z.string().nullable(),
  uploaded_at: isoTime,
});

export type SessionMetadata = z.infer<typeof SessionMetadata>;

export type Tokens = z.infer<typeof Tokens>;
