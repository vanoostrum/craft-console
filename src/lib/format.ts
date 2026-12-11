const euro = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** A cost, as `€1,234.50`. */
export function formatEuro(eur: number): string {
  return `€${euro.format(eur)}`;
}

/** The Max plan price: whole euros as `€93`, else with cents, as `€93.50`. */
export function formatPlanPrice(eur: number): string {
  return Number.isInteger(eur) ? `€${eur}` : formatEuro(eur);
}

/**
 * A duration, rounded to the nearest minute first: under 1h `27m`, under 10h
 * `5h02m`, from 10h whole hours rounded down, `196h`.
 */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 10) return `${hours}h`;
  return `${hours}h${String(minutes % 60).padStart(2, "0")}m`;
}

/** A time, or `—` for no time data. */
export function formatTime(seconds: number | null): string {
  return seconds === null ? "—" : formatDuration(seconds);
}

/** A cost, or `—` for no cost, such as the cost a ticket of a project with no tickets. */
export function formatCost(eur: number | null): string {
  return eur === null ? "—" : formatEuro(eur);
}

/** A Max share, as the estimate `≈ €12` in whole euros, or `—` for no share. */
export function formatShare(share: number | null): string {
  return share === null ? "—" : `≈ €${Math.round(share)}`;
}

const count = new Intl.NumberFormat("en-US");

/** A count, as `19,400`, or `—` for no count. */
export function formatCount(value: number | null): string {
  return value === null ? "—" : count.format(value);
}

/** An axis label: from 1,000 in thousands, as `2.5k` or `20k`, else as is, as `250`. */
export function formatAxis(value: number): string {
  return value >= 1000 ? `${value / 1000}k` : String(value);
}
