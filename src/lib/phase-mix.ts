import { PHASES, type Phase } from "./cost";
import type { PhaseValues } from "./projects";
import type { ShadeBy } from "./search-params";

/** The phase mix bar of a Projects row: the share in percent of each phase with a value, and its title. */
export type PhaseMix = {
  title: string;
  parts: { phase: Phase; share: number }[];
};

/** The phase mix of a project, by cost or by craft time. A total of 0 gives no parts and the title "no cost" or "no craft time". */
export function phaseMix(
  row: { phaseCost: PhaseValues; phaseWork: PhaseValues },
  shade: ShadeBy,
): PhaseMix {
  const values = shade === "cost" ? row.phaseCost : row.phaseWork;
  const total = PHASES.reduce((sum, phase) => sum + values[phase], 0);
  if (!(total > 0))
    return { title: shade === "cost" ? "no cost" : "no craft time", parts: [] };
  const parts = PHASES.filter((phase) => values[phase] > 0).map((phase) => ({
    phase,
    share: (100 * values[phase]) / total,
  }));
  return {
    title: parts
      .map(({ phase, share }) => `${phase} ${Math.round(share)}%`)
      .join(", "),
    parts,
  };
}
