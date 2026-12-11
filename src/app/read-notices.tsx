import type { ReadError } from "@/lib/read-error";

const SOURCE_NAME = {
  bucket: "the transcript bucket",
  linear: "Linear",
} as const;

/** A failed read: what could not be read, the reason, and what shows no numbers until then. */
function ErrorNotice({
  what,
  error,
  until,
}: {
  what: string;
  error: ReadError;
  until: string;
}) {
  return (
    <p className="notice error" role="alert">
      <strong>Could not read {what}:</strong> {error.reason}. {until}
    </p>
  );
}

/** The notice for a failed read of the sessions and tickets: `numbers` (the page, or on /versions the table) shows no numbers. */
export function ReadErrorNotice({
  error,
  numbers = "page",
}: {
  error: ReadError;
  numbers?: "page" | "table";
}) {
  return (
    <ErrorNotice
      what={SOURCE_NAME[error.source]}
      error={error}
      until={`The ${numbers} shows no numbers until the transcript bucket and Linear can both be read.`}
    />
  );
}

/** The notice for a failed read of the release metrics: the charts show no numbers. */
export function ReleaseReadErrorNotice({ error }: { error: ReadError }) {
  return (
    <ErrorNotice
      what="the release metrics"
      error={error}
      until="The charts show no numbers until the release metrics can be read."
    />
  );
}

/**
 * The notice that lists the files that could not be read, session files by
 * default; nothing when there are none.
 */
export function SkippedFilesNotice({
  unreadable,
  file = "session file",
}: {
  unreadable: string[];
  file?: "session file" | "release metrics file";
}) {
  if (unreadable.length === 0) return null;
  return (
    <div className="notice" role="status">
      {unreadable.length === 1
        ? `1 ${file} could not be read and is not counted:`
        : `${unreadable.length} ${file}s could not be read and are not counted:`}
      <ul>
        {unreadable.map((path) => (
          <li key={path}>{path}</li>
        ))}
      </ul>
    </div>
  );
}
