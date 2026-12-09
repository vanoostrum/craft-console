import { attributedSegments, type AttributedSegment } from "./attribution";
import type { Phase } from "./cost";
import { monthOf, segmentMonth } from "./max-share";
import { byText, mostCommon } from "./order";
import type { Ticket } from "./readers";
import {
  perPhase,
  phaseSums,
  sumOf,
  waitSeconds,
  workSeconds,
} from "./segment-sums";
import { repoSlug, type SessionMetadata } from "./session-metadata";

export type PhaseValues = Record<Phase, number>;

/** One row of the Projects overview: one repository, or the sessions outside a repository. */
export type Project = {
  /** The Linear project of most of its known tickets, the repository, or "No repository". */
  name: string;
  /** `<owner>/<repo>`, or null for the sessions outside a repository. */
  repository: string | null;
  /** The URL of the Linear project that names it, or null when its name is the repository. */
  linearUrl: string | null;
  /** How many keys its sessions name that Linear knows. */
  tickets: number;
  /** How many sessions the repository has. */
  sessions: number;
  /** Euros at the price table. */
  cost: number;
  /** Models with tokens that the price table cannot price, sorted. */
  missingModels: string[];
  /** Null when no segment has time data. */
  workSeconds: number | null;
  waitSeconds: number | null;
  phaseCost: PhaseValues;
  phaseWork: PhaseValues;
  /** The cost in the month of `now`, in Europe/Amsterdam. */
  monthCost: number;
};

export const NO_REPOSITORY = "No repository";

/** The path of a project page: `/projects/<owner>/<repo>`, or `/projects/no-repo` for the sessions outside a repository. */
export const projectPath = (repository: string | null) =>
  `/projects/${repoSlug(repository)}`;

/** All ticket keys that the sessions name, each once. */
export function ticketKeys(sessions: readonly SessionMetadata[]): string[] {
  return [...new Set(sessions.flatMap((session) => session.tickets))];
}

/** Each value under its key, in the order of the values. */
function groupBy<K, V>(
  values: readonly V[],
  key: (value: V) => K,
): Map<K, V[]> {
  const groups = new Map<K, V[]>();
  for (const value of values)
    groups.set(key(value), [...(groups.get(key(value)) ?? []), value]);
  return groups;
}

/** The Linear project of most tickets, the first by name on a tie; the repository when none has one; "No repository" outside a repository. */
function projectName(
  repository: string | null,
  named: readonly Ticket[],
): string {
  if (repository === null) return NO_REPOSITORY;
  const names = named.flatMap((t) => (t.project === null ? [] : [t.project]));
  return mostCommon(names, (name) => name) ?? repository;
}

/** The cost and time sums of a project's segments, in total, per phase, and in `month`. */
function projectSums(segments: readonly AttributedSegment[], month: string) {
  const all = segments.map((s) => s.segment);
  const total = sumOf(all);
  const phases = phaseSums(all);
  const inMonth = segments.filter(
    (s) => segmentMonth(s.segment, s.session.uploaded_at) === month,
  );
  return {
    cost: total.cost,
    missingModels: [...total.missing].sort(),
    workSeconds: workSeconds(total),
    waitSeconds: waitSeconds(total),
    phaseCost: perPhase((phase) => phases[phase].cost),
    phaseWork: perPhase((phase) => phases[phase].work),
    monthCost: sumOf(inMonth.map((s) => s.segment)).cost,
  };
}

/** The row of the sessions in `repository` (null: outside a repository) and the segments that count there. */
function projectRow(
  repository: string | null,
  group: readonly SessionMetadata[],
  segments: readonly AttributedSegment[],
  tickets: ReadonlyMap<string, Ticket>,
  month: string,
): Project {
  const named = [...new Set(group.flatMap((s) => s.tickets))].flatMap(
    (key) => tickets.get(key) ?? [],
  );
  const name = projectName(repository, named);
  return {
    name,
    repository,
    linearUrl:
      named.find((t) => t.project === name && t.projectUrl !== null)
        ?.projectUrl ?? null,
    tickets: named.length,
    sessions: group.length,
    ...projectSums(segments, month),
  };
}

/**
 * The Projects overview rows, in display order: by cost, highest first, then by
 * name, then by repository, and the sessions outside a repository last. The
 * numbers count each segment where `attributedSegments` puts it; the session
 * and ticket counts count where the sessions ran.
 */
export function projects(
  sessions: readonly SessionMetadata[],
  found: readonly Ticket[],
  now: Date,
): Project[] {
  const tickets = new Map(found.map((ticket) => [ticket.key, ticket]));
  const month = monthOf(now);
  const segments = groupBy(attributedSegments(sessions, found), (s) => s.repo);
  const rows = [...groupBy(sessions, (s) => s.repo)].map(
    ([repository, group]) =>
      projectRow(
        repository,
        group,
        segments.get(repository) ?? [],
        tickets,
        month,
      ),
  );
  const named = rows
    .filter(
      (row): row is Project & { repository: string } => row.repository !== null,
    )
    .sort(
      (a, b) =>
        b.cost - a.cost ||
        byText(a.name, b.name) ||
        byText(a.repository, b.repository),
    );
  return [...named, ...rows.filter((row) => row.repository === null)];
}
