import type { ReactNode } from "react";
import type { ShadeBy } from "@/lib/search-params";
import { ShadeSwitch } from "./shade-switch";
import { TopBar } from "./top-bar";

/**
 * The frame of every page: the top bar with its current tab, if any, the Shade by
 * switch of `shade.path` when the page shades, and `children` in main. It has
 * no hooks, so Server and Client Components both use it.
 */
export function PageFrame({
  current,
  shade,
  children,
}: {
  current?: Parameters<typeof TopBar>[0]["current"];
  shade?: { path: string; current: ShadeBy };
  children: ReactNode;
}) {
  return (
    <>
      <TopBar
        current={current}
        tools={
          shade && <ShadeSwitch path={shade.path} current={shade.current} />
        }
      />
      <main>{children}</main>
    </>
  );
}

/** The head of a panel: the title `id` with its sub line, and the panel's one action. The title is an h1, or an h2 for a second panel. */
export function PanelHead({
  id,
  title,
  sub,
  action,
  level: Heading = "h1",
}: {
  id: string;
  title: ReactNode;
  sub: ReactNode;
  action?: ReactNode;
  level?: "h1" | "h2";
}) {
  return (
    <div className="panel-head">
      <Heading id={id}>
        {title} <span className="sub">{sub}</span>
      </Heading>
      {action}
    </div>
  );
}
