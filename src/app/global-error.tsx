"use client";

import "./app-styles";
import { ErrorBody } from "./error-body";

/**
 * The page of an error in the root layout. It replaces the root layout, so it
 * renders its own html and body, with the app's styles and fonts.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <ErrorBody error={error} retry={retry} />
      </body>
    </html>
  );
}
