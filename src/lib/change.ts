/** The change line of one value against an older one. Null: no change line. */
export type Change =
  { kind: "change"; percent: number; vs: string } | { kind: "first" } | null;

/** A value at an older version, with the version that the change line names. */
export type Older = { value: number | null; version: string };

/**
 * The change of `value` against the nearest entry of `older` with a value,
 * `older` nearest first. `first` when there is no older entry at all. No
 * change line for no value, or when the base is missing or not above 0.
 */
export function change(value: number | null, older: readonly Older[]): Change {
  if (value === null) return null;
  if (older.length === 0) return { kind: "first" };
  const base = older.find((o) => o.value !== null);
  if (!base || !(base.value! > 0)) return null;
  // `|| 0` turns -0 into 0.
  const percent = Math.round((100 * (value - base.value!)) / base.value!) || 0;
  return { kind: "change", percent, vs: base.version };
}

/** The text of a change line, as `▲ 16% vs 2.8.2`, `▼ 3% vs 2.8.2`, `0% vs 2.8.2`, or `first version`. */
export function changeText(change: NonNullable<Change>): string {
  if (change.kind === "first") return "first version";
  const { percent, vs } = change;
  if (percent === 0) return `0% vs ${vs}`;
  return percent < 0 ? `▼ ${-percent}% vs ${vs}` : `▲ ${percent}% vs ${vs}`;
}
