import { z } from "zod";
import { parseJson } from "./parse-json";

/** The shape of a release's `metrics.json`, as `release_metrics.py` in vanoostrum/craft writes it (`format` 1). */

const Size = z.object({
  files: z.number(),
  lines: z.number(),
  words: z.number(),
});

export type Size = z.infer<typeof Size>;

/** Unknown fields are accepted and dropped, as in `SessionMetadata`. */
export const ReleaseMetrics = z.object({
  format: z.literal(1),
  /** The version without its `v`, such as `2.9.0`. */
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  commit: z.string(),
  released_at: z.iso.datetime({ offset: true }),
  total: Size,
  categories: z.object({
    lock: Size,
    python_tests: Size,
    python: Size,
    bash: Size,
    skill_text: Size,
    evals: Size,
    docs: Size,
    config: Size,
    other: Size,
  }),
  skills: z.record(z.string(), Size),
  /** The test count; null when the release step could not count the tests. */
  tests: z.number().int().nullable(),
  tests_error: z.string().nullable(),
});

export type ReleaseMetrics = z.infer<typeof ReleaseMetrics>;

/** The release metrics in `body`, or undefined for an unreadable release metrics file. */
export function parseReleaseMetrics(body: string): ReleaseMetrics | undefined {
  const parsed = ReleaseMetrics.safeParse(parseJson(body));
  return parsed.success ? parsed.data : undefined;
}
