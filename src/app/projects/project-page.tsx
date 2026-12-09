import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ConsoleSettings } from "@/lib/console-data";
import {
  formatCost,
  formatEuro,
  formatPlanPrice,
  formatShare,
  formatTime,
} from "@/lib/format";
import { shareMonth } from "@/lib/max-share";
import { loadProject } from "@/lib/project-page";
import {
  NO_REPOSITORY,
  perTicket,
  projectPath,
  type Project,
  type ProjectDetail,
} from "@/lib/projects";
import { ReadError } from "@/lib/read-error";
import {
  readShade,
  type SearchParams,
  type ShadeBy,
} from "@/lib/search-params";
import { SHADE_LABEL } from "@/lib/shade";
import { MissingCostNote } from "../missing-cost-note";
import { PageFrame, PanelHead } from "../page-frame";
import { ReadErrorNotice, SkippedFilesNotice } from "../read-notices";
import { withShade } from "../shade-switch";
import { Grid } from "./grid";

const PLAN_NOTE =
  'A plan holds its plan ticket, with the brainstorm and setup sessions of its brief, and its tickets by milestone. "No ticket" is work that names no ticket, such as a craft:next run on its own, and brief sessions whose plan does not exist yet.';

const NO_REPO_NOTE =
  "Sessions that ran outside a repository. A brief session moves to the project of the plan that links its brief, once that plan exists.";

/** The name of `repo` when the read failed: its repository, or "No repository". */
const repoName = (repo: string | null) => repo ?? NO_REPOSITORY;

/** The name that the title and the crumbs show for what `loadProject` gave. */
const nameOf = (
  data: Awaited<ReturnType<typeof loadProject>>,
  repo: string | null,
) =>
  data === null
    ? "Not found"
    : data instanceof ReadError
      ? repoName(repo)
      : data.project.name;

export async function projectMetadata(repo: string | null): Promise<Metadata> {
  return { title: `${nameOf(await loadProject(repo), repo)} · Craft Console` };
}

/** The four tiles: cost, craft time, waiting on you, and the Max share. */
function Tiles({
  project,
  share,
  settings,
}: {
  project: Project;
  share: number | null;
  settings: ConsoleSettings;
}) {
  const n = project.tickets;
  const average = perTicket(project);
  return (
    <div className="summary" aria-label={`${project.name} totals`}>
      <div className="tile">
        <div className="k">Cost</div>
        <div className="v">
          {formatEuro(project.cost)}
          {project.missingModels.length > 0 && " *"}
        </div>
        <small>
          {n === 1 ? "1 ticket" : `${n} tickets`} · {formatCost(average.cost)} a
          ticket
        </small>
      </div>
      <div className="tile">
        <div className="k">Craft time</div>
        <div className="v">{formatTime(project.workSeconds)}</div>
        <small>{formatTime(average.workSeconds)} a ticket</small>
      </div>
      <div className="tile">
        <div className="k">Waiting on you</div>
        <div className="v wait">{formatTime(project.waitSeconds)}</div>
        <small>time between craft&apos;s question and your answer</small>
      </div>
      <div className="tile">
        <div className="k">Max share · {shareMonth(settings.now, "short")}</div>
        <div className="v est">{formatShare(share)}</div>
        <small>
          estimate, of your {formatPlanPrice(settings.maxPlanEur)} Max plan
        </small>
      </div>
    </div>
  );
}

/** The head of the grid panel: the project, its repository, and Open in Linear when Linear names it. */
function GridHead({ project, shade }: { project: Project; shade: ShadeBy }) {
  const { repository, linearUrl } = project;
  return (
    <PanelHead
      id="grid-title"
      title={project.name}
      sub={`${repository === null ? "" : `${repository} `}/ tickets × phases · each cell: cost, then craft working time · shade = ${SHADE_LABEL[shade]}`}
      action={
        repository !== null &&
        linearUrl !== null && (
          <a className="primary" href={linearUrl}>
            Open in Linear
          </a>
        )
      }
    />
  );
}

/** A project's numbers: the skipped-files notice, the tiles, and the grid panel with its notes. */
function ProjectBody({
  data,
  shade,
}: {
  data: ProjectDetail & { settings: ConsoleSettings; unreadable: string[] };
  shade: ShadeBy;
}) {
  const { project } = data;
  return (
    <>
      <SkippedFilesNotice unreadable={data.unreadable} />
      <Tiles project={project} share={data.share} settings={data.settings} />
      <section className="panel" aria-labelledby="grid-title">
        <GridHead project={project} shade={shade} />
        <Grid grid={data.grid} shade={shade} />
        <p className="note">
          {project.repository === null ? NO_REPO_NOTE : PLAN_NOTE}
        </p>
        <MissingCostNote models={project.missingModels} />
      </section>
    </>
  );
}

/** The project page of `repo`: the crumbs, then the tiles and the tickets × phases grid, or the notice of a failed read. */
export async function ProjectPage({
  repo,
  searchParams,
}: {
  repo: string | null;
  searchParams: SearchParams;
}) {
  const shade = await readShade(searchParams);
  const data = await loadProject(repo);
  if (data === null) notFound();
  return (
    <PageFrame current="/" shade={{ path: projectPath(repo), current: shade }}>
      <p className="crumbs">
        <Link href={withShade("/", shade)}>Projects</Link> /{" "}
        {nameOf(data, repo)}
      </p>
      {data instanceof ReadError ? (
        <ReadErrorNotice error={data} />
      ) : (
        <ProjectBody data={data} shade={shade} />
      )}
    </PageFrame>
  );
}
