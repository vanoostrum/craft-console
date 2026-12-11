import { craftSize, type CraftSize } from "@/lib/craft-size";
import { ReadError } from "@/lib/read-error";
import type { ReleaseRead } from "@/lib/readers";
import type { ShadeBy } from "@/lib/search-params";
import { PanelHead } from "../page-frame";
import { ReleaseReadErrorNotice, SkippedFilesNotice } from "../read-notices";
import { LineChart } from "./line-chart";

const EMPTY = "No craft release has size metrics yet.";

const NOTE =
  "Each point is one craft release, measured at its tag. Words count Markdown: skill text and docs. Lines count code. Totals count every file of the repo. Point at a chart to read the values of one release.";

const NO_TESTS =
  " A release without a test count leaves a gap in the Tests chart.";

/** The skill dropdown with its Show button: a GET form to /versions that keeps the shade. */
function SkillPicker({ size, shade }: { size: CraftSize; shade: ShadeBy }) {
  return (
    <form className="pick" method="get" action="/versions">
      <label htmlFor="skill">Skill</label>
      {/* The key resets the choice when a client navigation changes the skill. */}
      <select
        key={size.skill}
        id="skill"
        name="skill"
        defaultValue={size.skill ?? undefined}
      >
        {size.skills.map((skill) => (
          <option key={skill} value={skill}>
            {skill}
          </option>
        ))}
      </select>
      <input type="hidden" name="shade" value={shade} />
      <button type="submit">Show</button>
    </form>
  );
}

function Charts({
  read,
  skill,
  shade,
}: {
  read: ReleaseRead;
  skill: string | undefined;
  shade: ShadeBy;
}) {
  const size = craftSize(read.releases, skill);
  if (size.versions.length === 0) return <p className="note">{EMPTY}</p>;
  return (
    <>
      <div className="charts">
        {size.charts.map((chart) => (
          <LineChart key={chart.title} chart={chart} versions={size.versions}>
            {chart.title === "Skill words" && (
              <SkillPicker size={size} shade={shade} />
            )}
          </LineChart>
        ))}
      </div>
      <p className="note">
        {NOTE}
        {size.missingTests && NO_TESTS}
      </p>
    </>
  );
}

/**
 * The Craft size panel of the Craft versions page: six charts of craft's
 * release metrics, or the notice of a failed read. It does not depend on the
 * cost read.
 */
export function CraftSizePanel({
  read,
  skill,
  shade,
}: {
  read: ReleaseRead | ReadError;
  skill: string | undefined;
  shade: ShadeBy;
}) {
  return (
    <section className="panel" aria-labelledby="size-title">
      <PanelHead
        id="size-title"
        level="h2"
        title="Craft size"
        sub="/ per craft release · words for Markdown, lines for code"
      />
      {read instanceof ReadError ? (
        <ReleaseReadErrorNotice error={read} />
      ) : (
        <>
          <SkippedFilesNotice
            unreadable={read.unreadable}
            file="release metrics file"
          />
          <Charts read={read} skill={skill} shade={shade} />
        </>
      )}
    </section>
  );
}
