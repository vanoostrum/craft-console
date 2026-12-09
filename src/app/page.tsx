import type { Metadata } from "next";
import Link from "next/link";
import { consoleSettings, type ConsoleSettings } from "@/lib/console-data";
import { allMissingModels, PHASES } from "@/lib/cost";
import { projectsRead, type ProjectsRead } from "@/lib/data-source";
import {
  formatCost,
  formatEuro,
  formatPlanPrice,
  formatShare,
  formatTime,
} from "@/lib/format";
import { BUCKET } from "@/lib/live-readers";
import { maxShare, shareMonth } from "@/lib/max-share";
import { phaseMix } from "@/lib/phase-mix";
import { perTicket, projectPath, projects, type Project } from "@/lib/projects";
import { ReadError } from "@/lib/read-error";
import {
  readShade,
  type SearchParams,
  type ShadeBy,
} from "@/lib/search-params";
import { SHADE_LABEL } from "@/lib/shade";
import { MissingCostNote } from "./missing-cost-note";
import { PageFrame, PanelHead } from "./page-frame";
import { ReadErrorNotice, SkippedFilesNotice } from "./read-notices";
import { withShade } from "./shade-switch";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Projects · Craft Console" };

const BUCKET_URL = `https://console.cloud.google.com/storage/browser/${BUCKET}`;

function PhaseMix({ row, shade }: { row: Project; shade: ShadeBy }) {
  const { title, parts } = phaseMix(row, shade);
  return (
    <div className="mix" title={title}>
      {parts.map(({ phase, share }) => (
        <span
          key={phase}
          className={`p-${phase}`}
          style={{ width: `${share}%` }}
        />
      ))}
    </div>
  );
}

function ProjectRow({
  row,
  share,
  shade,
}: {
  row: Project;
  share: number | null;
  shade: ShadeBy;
}) {
  const average = perTicket(row);
  return (
    <tr
      className={row.repository === null ? "no-repo" : undefined}
      data-sessions={row.sessions}
    >
      <td className="name">
        <Link href={withShade(projectPath(row.repository), shade)}>
          {row.name}
        </Link>
        {row.repository !== null && (
          <>
            {/* A break point, so a long name can wrap on a phone. */}
            <wbr />
            <span className="repo">{row.repository}</span>
          </>
        )}
      </td>
      <td className="num">{row.tickets}</td>
      <td className="num strong">
        {formatEuro(row.cost)}
        {row.missingModels.length > 0 && " *"}
      </td>
      <td className="num">{formatCost(average.cost)}</td>
      <td className="num strong">{formatTime(row.workSeconds)}</td>
      <td className="num">{formatTime(average.workSeconds)}</td>
      <td className="num wait">{formatTime(row.waitSeconds)}</td>
      <td className="num est">{formatShare(share)}</td>
      <td>
        <PhaseMix row={row} shade={shade} />
      </td>
    </tr>
  );
}

/** The table of projects, the legend, and the notes of a read. */
function ProjectsTable({
  read,
  settings,
  shade,
}: {
  read: ProjectsRead;
  settings: ConsoleSettings;
  shade: ShadeBy;
}) {
  const rows = projects(read.sessions, read.tickets, settings.now);
  const shares = maxShare(rows, settings.maxPlanEur);
  return (
    <>
      <SkippedFilesNotice unreadable={read.unreadable} />
      <table>
        <thead>
          <tr>
            <th>Project</th>
            <th className="num">Tickets</th>
            <th className="num">Cost</th>
            <th className="num">Avg cost</th>
            <th className="num">Craft time</th>
            <th className="num">Avg time</th>
            <th className="num">Waiting on you</th>
            <th className="num">
              Max share · {shareMonth(settings.now, "short")}
            </th>
            <th className="mix-col">Phase mix · {SHADE_LABEL[shade]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td className="empty-row" colSpan={9}>
                No sessions in the transcript bucket yet.
              </td>
            </tr>
          )}
          {rows.map((row, index) => (
            <ProjectRow
              key={projectPath(row.repository)}
              row={row}
              share={shares[index]}
              shade={shade}
            />
          ))}
        </tbody>
      </table>
      {rows.length > 0 && (
        <>
          <div className="legend">
            {PHASES.map((phase) => (
              <span key={phase}>
                <i className={`p-${phase}`} />
                {phase}
              </span>
            ))}
          </div>
          <MissingCostNote models={allMissingModels(rows)} />
          <p className="note">
            Max share: your {formatPlanPrice(settings.maxPlanEur)} Max plan for{" "}
            {shareMonth(settings.now, "long")}, split over the projects by their
            cost this month. An estimate: it assumes all Max use is craft.
          </p>
        </>
      )}
    </>
  );
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const shade = await readShade(searchParams);
  const settings = consoleSettings();
  const read = await projectsRead();
  return (
    <PageFrame current="/" shade={{ path: "/", current: shade }}>
      <section className="panel" aria-labelledby="projects-title">
        <PanelHead
          id="projects-title"
          title="Projects"
          sub={`/ cost at API list prices, craft working time · phase mix by ${SHADE_LABEL[shade]}`}
          action={
            <a className="primary" href={BUCKET_URL}>
              Open the bucket
            </a>
          }
        />
        {read instanceof ReadError ? (
          <ReadErrorNotice error={read} />
        ) : (
          <ProjectsTable read={read.value} settings={settings} shade={shade} />
        )}
      </section>
    </PageFrame>
  );
}
