import "server-only";
import { cachedRead, type Cached } from "./cached-read";
import { consoleSettings, type ConsoleSettings } from "./console-data";
import { fixtureReaders } from "./fixture-readers";
import { liveReaders } from "./live-readers";
import { ReadError } from "./read-error";
import type { Readers, ReleaseRead, Ticket } from "./readers";
import { ticketKeys } from "./projects";
import type { SessionMetadata } from "./session-metadata";

/**
 * The readers for the data source in settings. The start check in scripts/start.ts
 * parses the same settings, so a wrong value never shows fixture data.
 */
export function selectReaders(settings: ConsoleSettings): Readers {
  return settings.source === "live" ? liveReaders(settings) : fixtureReaders;
}

/** One read of the data source: the sessions, the unreadable session files, and the tickets they name. */
export type ProjectsRead = {
  sessions: SessionMetadata[];
  unreadable: string[];
  tickets: Ticket[];
};

/**
 * Read the bucket, then the tickets its sessions name in Linear, as one result.
 * The parents of those tickets come from a second lookup, because a plan
 * ticket that no session names is not in the first answer. The overview and
 * the project page both read through this, so they see the same tickets.
 */
export async function readProjects(readers: Readers): Promise<ProjectsRead> {
  const { sessions, unreadable } = await readers.sessions.sessions();
  const tickets = await readers.tickets.tickets(ticketKeys(sessions));
  const held = new Set(tickets.map((ticket) => ticket.key));
  const parents = [
    ...new Set(
      tickets
        .map((ticket) => ticket.parent)
        .filter((key): key is string => key !== null && !held.has(key)),
    ),
  ];
  const more = parents.length > 0 ? await readers.tickets.tickets(parents) : [];
  return { sessions, unreadable, tickets: [...tickets, ...more] };
}

let projects: (() => Promise<Cached<ProjectsRead>>) | undefined;

/** The read for the Projects page, the project pages, and the Craft versions page, kept for 5 minutes. A failed read returns its ReadError and is not kept. Every other error is thrown again. */
export function projectsRead(): Promise<Cached<ProjectsRead> | ReadError> {
  projects ??= cachedRead(() => readProjects(selectReaders(consoleSettings())));
  return orReadError(projects());
}

/** The value of a read, or its ReadError. Every other error is thrown again. */
function orReadError<T>(read: Promise<T>): Promise<T | ReadError> {
  return read.catch((error: unknown) => {
    if (error instanceof ReadError) return error;
    throw error;
  });
}

let releases: (() => Promise<Cached<ReleaseRead>>) | undefined;

/**
 * The release metrics for the Craft size panel. The read is kept for 5
 * minutes, and the live reader keeps each file that parses for the life of the
 * server. A failed read returns its ReadError and is not kept.
 */
export function releasesRead(): Promise<Cached<ReleaseRead> | ReadError> {
  releases ??= cachedRead(() =>
    selectReaders(consoleSettings()).releases.releases(),
  );
  return orReadError(releases());
}
