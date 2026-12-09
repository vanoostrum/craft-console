/** Text in code unit order, as `<` compares strings. */
export const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Keys sort by team, then by number: `NAP-99` before `NAP-100`. */
export function byKey(a: string, b: string): number {
  const [, at = a, an = ""] = /^(.*)-(\d+)$/.exec(a) ?? [];
  const [, bt = b, bn = ""] = /^(.*)-(\d+)$/.exec(b) ?? [];
  return byText(at, bt) || Number(an) - Number(bn) || byText(a, b);
}

/**
 * The value that occurs most often, the first by `byText` of its `name` on a
 * tie; undefined for no values. Values are counted as they are, so null can win.
 */
export function mostCommon<T>(
  values: readonly T[],
  name: (value: T) => string,
): T | undefined {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const ranked = [...counts].sort(
    ([a, an], [b, bn]) => bn - an || byText(name(a), name(b)),
  );
  return ranked[0]?.[0];
}
