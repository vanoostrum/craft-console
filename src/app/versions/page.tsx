import type { Metadata } from "next";
import { allMissingModels, PHASES } from "@/lib/cost";
import { changeText, type Change } from "@/lib/change";
import { craftVersions, type VersionRow } from "@/lib/craft-versions";
import {
  projectsRead,
  releasesRead,
  type ProjectsRead,
} from "@/lib/data-source";
import { formatEuro, formatTime } from "@/lib/format";
import { ReadError } from "@/lib/read-error";
import {
  readShade,
  readSkill,
  type SearchParams,
  type ShadeBy,
} from "@/lib/search-params";
import { SHADE_LABEL, shadeClass } from "@/lib/shade";
import { MissingCostNote } from "../missing-cost-note";
import { PageFrame, PanelHead } from "../page-frame";
import { PhaseCell } from "../phase-cell";
import { ReadErrorNotice, SkippedFilesNotice } from "../read-notices";
import { CraftSizePanel } from "./craft-size-panel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Craft versions · Craft Console" };

const RELEASES = "https://github.com/vanoostrum/craft/releases";

const NOTE =
  'A phase counts toward the craft version that ran it. A cell is the average over the tickets that had that phase on that version, and "cost a ticket" is the sum of the cells. Work that names no ticket is left out. Craft time averages only over the tickets with time data. Sessions without a known craft version are under "Unknown version" and are not compared.';

/** A change line of the table: green when the total went down, red when it went up. */
function Delta({ change }: { change: Change }) {
  if (change === null) return null;
  const percent = change.kind === "change" ? change.percent : 0;
  const tone = percent < 0 ? " down" : percent > 0 ? " up" : "";
  return <span className={`delta${tone}`}>{changeText(change)}</span>;
}

function VersionLine({
  row,
  largest,
  shade,
}: {
  row: VersionRow;
  largest: { cost: number; workSeconds: number };
  shade: ShadeBy;
}) {
  return (
    <tr className={row.version === null ? "unknown" : undefined}>
      <td>
        {row.version === null ? (
          "Unknown version"
        ) : (
          <span className="key">{row.version}</span>
        )}
      </td>
      <td>{row.tickets}</td>
      {PHASES.map((phase) => (
        <PhaseCell
          key={phase}
          cell={row.cells[phase]}
          step={
            row.version === null
              ? null
              : shadeClass(row.cells[phase], largest, shade)
          }
        />
      ))}
      <td className="tot sep">
        {formatEuro(row.cost)}
        {row.missingModels.length > 0 && " *"}
        <Delta change={row.costChange} />
      </td>
      <td className="tot">
        {formatTime(row.workSeconds)}
        <Delta change={row.timeChange} />
      </td>
    </tr>
  );
}

/** The table of craft versions and its notes, or the empty line when no known version has finished a ticket. */
function VersionsTable({
  read,
  shade,
}: {
  read: ProjectsRead;
  shade: ShadeBy;
}) {
  const { rows, largest } = craftVersions(read.sessions, read.tickets);
  const notices = <SkippedFilesNotice unreadable={read.unreadable} />;
  if (!rows.some((row) => row.version !== null))
    return (
      <>
        {notices}
        <p className="note">No craft version has finished a ticket yet.</p>
      </>
    );
  return (
    <>
      {notices}
      <table className="grid">
        <thead>
          <tr>
            <th>Version</th>
            <th>Tickets</th>
            {PHASES.map((phase) => (
              <th key={phase}>{phase}</th>
            ))}
            <th className="sep">cost a ticket</th>
            <th>time a ticket</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <VersionLine
              key={row.version ?? "unknown"}
              row={row}
              largest={largest}
              shade={shade}
            />
          ))}
        </tbody>
      </table>
      <p className="note">{NOTE}</p>
      <MissingCostNote models={allMissingModels(rows)} />
    </>
  );
}

export default async function CraftVersionsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const [shade, skill, read, sizeRead] = await Promise.all([
    readShade(searchParams),
    readSkill(searchParams),
    projectsRead(),
    releasesRead(),
  ]);
  return (
    <PageFrame
      current="/versions"
      shade={{ path: "/versions", current: shade }}
    >
      <section className="panel" aria-labelledby="versions-title">
        <PanelHead
          id="versions-title"
          title="Craft versions"
          sub={`/ average per ticket, all projects · each cell: cost, then craft working time · shade = ${SHADE_LABEL[shade]}`}
          action={
            <a className="primary" href={RELEASES}>
              Craft releases
            </a>
          }
        />
        {read instanceof ReadError ? (
          <ReadErrorNotice error={read} numbers="table" />
        ) : (
          <VersionsTable read={read.value} shade={shade} />
        )}
      </section>
      <CraftSizePanel
        read={sizeRead instanceof ReadError ? sizeRead : sizeRead.value}
        skill={skill}
        shade={shade}
      />
    </PageFrame>
  );
}
