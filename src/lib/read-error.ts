/** The source of a failed read, as the Projects page names it. */
export type ReadSource = "bucket" | "linear";

/**
 * A live read that failed. reason is safe to show: an HTTP status, a network
 * error, a GraphQL error message, a fixed credential reason, or a fixed reason
 * such as "unexpected answer" (with the key for a Linear issue) or "no data in
 * the answer". Never a credential.
 */
export class ReadError extends Error {
  constructor(
    readonly source: ReadSource,
    readonly reason: string,
  ) {
    super(reason);
    this.name = "ReadError";
  }
}

/** A failed HTTP answer, as "403 Forbidden". */
export function httpReason(response: Response): string {
  return `${response.status} ${response.statusText}`.trim();
}

/** The messages of the TypeError that Node's fetch throws: a request that got no answer, and a body cut off while it is read. */
const NETWORK_FAILURES = new Set(["fetch failed", "terminated"]);

/** The ReadError for a ReadError, a network failure of fetch, or a body cut off while it is read. Throws every other error again. */
export function readError(source: ReadSource, error: unknown): ReadError {
  if (error instanceof ReadError) return error;
  if (error instanceof TypeError && NETWORK_FAILURES.has(error.message)) {
    const { cause } = error;
    return new ReadError(
      source,
      cause instanceof Error && cause.message ? cause.message : error.message,
    );
  }
  throw error;
}
