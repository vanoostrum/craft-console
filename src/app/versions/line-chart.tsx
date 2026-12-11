"use client";

import { useState, type PointerEvent, type ReactNode } from "react";
import { changeText } from "@/lib/change";
import type { SizeChart } from "@/lib/craft-size";
import { formatAxis, formatCount } from "@/lib/format";

/** The x of release `i` of `n` in the plot's 0–100 box. */
const xOf = (i: number, n: number) => (n > 1 ? (100 * i) / (n - 1) : 50);

const point = (n: number) => n.toFixed(1);

/** The runs of releases with a value: a gap in the values breaks the line. */
function runs(values: (number | null)[]): number[][] {
  const out: number[][] = [];
  values.forEach((value, i) => {
    if (value === null) return;
    const last = out.at(-1);
    if (last && last.at(-1) === i - 1) last.push(i);
    else out.push([i]);
  });
  return out;
}

/**
 * One chart of the Craft size panel: the readout of one release, and the
 * plot. Without a pointer the readout shows the newest release. Pointing at
 * the plot, or a tap on it, moves a hairline and the readout to the nearest
 * release.
 */
export function LineChart({
  chart: { title, top, series },
  versions,
  children,
}: {
  chart: SizeChart;
  versions: string[];
  /** The chart's control in its caption, such as the skill picker. */
  children?: ReactNode;
}) {
  const n = versions.length;
  const [hover, setHover] = useState<number | null>(null);
  const at = hover ?? n - 1;
  const y = (value: number) => point(100 - (100 * value) / top);

  const pointAt = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    setHover(Math.min(n - 1, Math.max(0, Math.round(share * (n - 1)))));
  };
  // A tap ends with a pointerleave: keep the tapped release until the next tap.
  const leave = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType !== "touch") setHover(null);
  };

  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">{title}</span>
        {children}
      </figcaption>
      <ul className="series">
        <li className="at">{versions[at]}</li>
        {series.map((line, k) => {
          const change = line.changes[at];
          return (
            <li key={line.name}>
              {series.length > 1 && <i className={`s${k + 1}`} />}
              <span className="name">{line.name}</span>{" "}
              <b>{formatCount(line.values[at])}</b>
              {change && (
                <>
                  {" "}
                  <span className="change">{changeText(change)}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <div className="plot">
        <div className="y-axis">
          <span>{formatAxis(top)}</span>
          <span>{formatAxis(top / 2)}</span>
          <span>0</span>
        </div>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={`${title} per craft release, ${versions[0]} to ${versions[n - 1]}`}
          onPointerMove={pointAt}
          onPointerDown={pointAt}
          onPointerLeave={leave}
        >
          {[100, 50, 0].map((gridY) => (
            <line
              key={gridY}
              className="grid-line"
              x1="0"
              x2="100"
              y1={gridY}
              y2={gridY}
            />
          ))}
          {hover !== null && (
            <line
              className="crosshair"
              x1={point(xOf(hover, n))}
              x2={point(xOf(hover, n))}
              y1="0"
              y2="100"
            />
          )}
          {series.map((line, k) => {
            const cls = `s${k + 1}`;
            return (
              <g key={line.name}>
                {runs(line.values).map((run) => (
                  <polyline
                    key={run[0]}
                    className={`line ${cls}`}
                    points={run
                      .map((i) => `${point(xOf(i, n))},${y(line.values[i]!)}`)
                      .join(" ")}
                  />
                ))}
                {line.values.map((value, i) =>
                  value === null ? null : (
                    <line
                      key={i}
                      className={`dot ${cls}${i === at ? " big" : ""}`}
                      x1={point(xOf(i, n))}
                      x2={point(xOf(i, n))}
                      y1={y(value)}
                      y2={y(value)}
                    />
                  ),
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="x-axis">
        <span>{versions[0]}</span>
        <span>{versions[n - 1]}</span>
      </div>
    </figure>
  );
}
