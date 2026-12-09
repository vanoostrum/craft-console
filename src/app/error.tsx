"use client";

import { ErrorBody } from "./error-body";

/** The page of an unexpected error on any page, in the app's look. */
export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ErrorBody error={error} retry={retry} />;
}
