import { sameBrief } from "./brief";
import { mostCommon } from "./order";
import type { Ticket } from "./readers";
import {
  repoSlug,
  type Segment,
  type SessionMetadata,
} from "./session-metadata";

/** A segment with the repository and the ticket key it counts toward. */
export type AttributedSegment = {
  segment: Segment;
  session: SessionMetadata;
  /** The repository of the project it counts in, or null outside a repository: where it ran, or the repository of the plan its brief moved it to. */
  repo: string | null;
  /** The ticket it counts toward: its own `ticket`, or the plan ticket its brief moved it to. */
  ticket: string | null;
};

/**
 * Each segment with its repository and its ticket, after the brief move: a
 * segment whose `brief` has the document id of a plan ticket's `brief` counts
 * toward that plan ticket, in the repository of the plan. A plan belongs to the
 * repository of its plan ticket's segments, or, when no segment names the plan
 * ticket, of its tickets' segments. A brief that matches no plan, or a plan with
 * no segments yet, leaves the segment where it ran. A plan whose segments ran
 * outside a repository moves the segment to its plan ticket, outside a
 * repository.
 */
export function attributedSegments(
  sessions: readonly SessionMetadata[],
  tickets: readonly Ticket[],
): AttributedSegment[] {
  const own: AttributedSegment[] = sessions.flatMap((session) =>
    session.segments.map((segment) => ({
      segment,
      session,
      repo: session.repo,
      ticket: segment.ticket,
    })),
  );
  const plans = tickets.filter((ticket) => ticket.brief !== null);
  if (plans.length === 0) return own;
  const parents = new Map(tickets.map((t) => [t.key, t.parent]));
  /** The repository with the most of the matching segments, the first by stored name on a tie; undefined for none. */
  const mostSegments = (match: (s: AttributedSegment) => boolean) =>
    mostCommon(
      own.filter(match).map((s) => s.repo),
      repoSlug,
    );
  const planRepo = (key: string) => {
    const ofPlanTicket = mostSegments((s) => s.ticket === key);
    // Not `??`: a plan ticket outside a repository gives null, and keeps it.
    return ofPlanTicket !== undefined
      ? ofPlanTicket
      : mostSegments((s) => s.ticket !== null && parents.get(s.ticket) === key);
  };
  return own.map((s) => {
    const brief = s.segment.brief ?? null;
    if (brief === null) return s;
    const plan = plans.find((ticket) => sameBrief(ticket.brief, brief));
    if (plan === undefined) return s;
    const repo = planRepo(plan.key);
    return repo === undefined ? s : { ...s, repo, ticket: plan.key };
  });
}
