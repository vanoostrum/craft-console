import "server-only";
import { cache } from "react";
import { consoleSettings } from "./console-data";
import { projectsRead } from "./data-source";
import { projectDetail } from "./projects";
import { ReadError } from "./read-error";

/**
 * The project of `repository` (null: outside a repository) for its project
 * page: its detail, the settings, and the unreadable files of the read it
 * comes from; null when it has no sessions, or the `ReadError` of a failed
 * read. One read per request.
 */
export const loadProject = cache(async (repository: string | null) => {
  const read = await projectsRead();
  if (read instanceof ReadError) return read;
  const settings = consoleSettings();
  const detail = projectDetail(read.value, repository, settings);
  return detail && { ...detail, settings, unreadable: read.value.unreadable };
});
