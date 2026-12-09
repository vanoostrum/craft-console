import { formatDuration, formatEuro } from "@/lib/format";

/** One phase cell of a grid: its cost, then its craft time when it has time data, in shade class `step`; `·` for an empty cell. */
export function PhaseCell({
  cell,
  step,
}: {
  cell: { cost: number; workSeconds: number | null } | null;
  step: string | null;
}) {
  if (cell === null) return <td className="empty">·</td>;
  return (
    <td className={step === null ? "cell" : `cell ${step}`}>
      <div>{formatEuro(cell.cost)}</div>
      {cell.workSeconds !== null && (
        <div>{formatDuration(cell.workSeconds)}</div>
      )}
    </td>
  );
}
