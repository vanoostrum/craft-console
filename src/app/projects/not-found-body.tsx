"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PageFrame, PanelHead } from "../page-frame";

/**
 * The 404 page of a project page with no sessions. A `not-found.tsx` gets no
 * params, so it shows the repository from the path.
 */
export function NotFoundBody() {
  const path = usePathname();
  const repository = decodeURIComponent(path.replace(/^\/projects\//, ""));
  return (
    <PageFrame current="/" shade={{ path, current: "cost" }}>
      <p className="crumbs">
        <Link href="/">Projects</Link> / {repository}
      </p>
      <section className="panel" aria-labelledby="nf-title">
        <PanelHead
          id="nf-title"
          title={`No sessions for ${repository}`}
          sub="/ craft has no session in this repository. Check the address, or go back to Projects."
          action={
            <Link className="primary" href="/">
              Back to Projects
            </Link>
          }
        />
      </section>
    </PageFrame>
  );
}
