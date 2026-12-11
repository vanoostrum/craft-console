// Builders of the parsed lib types for the unit tests. The name does not end in
// `.test.ts`, because Vitest fails a test file that holds no test.
import type { Ticket } from "./readers";
import type { ReleaseMetrics, Size } from "./release-metrics";
import type { Segment, SessionMetadata } from "./session-metadata";

/** A Done ticket of the Linear project "Sample", with no parent, milestone, or brief. */
export const ticket = (key: string, over: Partial<Ticket> = {}): Ticket => ({
  key,
  title: `Feature ${key}`,
  state: "Done",
  stateType: "completed",
  project: "Sample",
  projectUrl: null,
  milestone: null,
  parent: null,
  brief: null,
  ...over,
});

/** A build segment of `output` output tokens of claude-opus-5-5: 1M output tokens cost $20. */
export const segment = (
  ticketKey: string | null,
  output: number,
  over: Partial<Segment> = {},
): Segment => ({
  step: "build",
  ticket: ticketKey,
  started_at: null,
  ended_at: null,
  tokens: {
    "claude-opus-5-5": {
      input_tokens: 0,
      output_tokens: output,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    },
  },
  subagents: [],
  ...over,
});

/** A session in `repo` (null: outside a repository) with these segments. */
export const session = (
  repo: string | null,
  segments: Segment[],
  over: Partial<SessionMetadata> = {},
): SessionMetadata => ({
  repo,
  branch: "main",
  session_id: `s-${repo}-${segments.length}`,
  tickets: [],
  segments,
  event: null,
  uploaded_at: "2026-11-01T00:00:00Z",
  ...over,
});

const size = (lines: number, words: number): Size => ({
  files: 1,
  lines,
  words,
});

/**
 * The release metrics of `version`, with every size 0, no skill, and 0 tests.
 * `skills` gives the words of each skill.
 */
export const release = (
  version: string,
  skills: Record<string, number> = {},
  over: Partial<ReleaseMetrics> = {},
): ReleaseMetrics => ({
  format: 1,
  version,
  commit: "0".repeat(40),
  released_at: "2026-11-01T00:00:00Z",
  total: size(0, 0),
  categories: {
    lock: size(0, 0),
    python_tests: size(0, 0),
    python: size(0, 0),
    bash: size(0, 0),
    skill_text: size(0, 0),
    evals: size(0, 0),
    docs: size(0, 0),
    config: size(0, 0),
    other: size(0, 0),
  },
  skills: Object.fromEntries(
    Object.entries(skills).map(([name, words]) => [name, size(0, words)]),
  ),
  tests: 0,
  tests_error: null,
  ...over,
});
