/**
 * The notice text of the error page after its bold lead. It ends with the
 * error id only when `error` has one: an `Error` with a string `digest`, which
 * Next.js gives a server error. It never holds the error's message.
 */
export function errorNotice(error: unknown): string {
  const notice =
    "Try again. If the error stays, check the Console's settings and its server log.";
  const id =
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string"
      ? error.digest
      : null;
  return id === null ? notice : `${notice} Error id: ${id}.`;
}
