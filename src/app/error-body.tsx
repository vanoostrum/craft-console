"use client";

import { errorNotice } from "@/lib/error-notice";
import { PageFrame, PanelHead } from "./page-frame";

/**
 * The page of an unexpected error, as design/pages/error/default.html draws
 * it: no current tab, no Shade by switch, and "Try again", which calls
 * `retry`. It never shows the error's message, which can hold a setting value.
 */
export function ErrorBody({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <PageFrame>
      <title>Error · Craft Console</title>
      <section className="panel" aria-labelledby="error-title">
        <PanelHead
          id="error-title"
          title="Something went wrong"
          sub="/ the Console hit an error it did not expect"
          action={
            <button type="button" className="primary" onClick={() => retry()}>
              Try again
            </button>
          }
        />
        <p className="notice error" role="alert">
          <strong>The page could not load.</strong> {errorNotice(error)}
        </p>
      </section>
    </PageFrame>
  );
}
