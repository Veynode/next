import type { Bench } from "./session";

/**
 * The icons of web pages in what a page far away is told of its tabs. They are most of it by far, and each address and
 * title of any tab brings all of them once more: so one that was told of a tab goes as an empty one from then on. Who opens
 * a connection for this names it there, as an earlier page would show none.
 */
export const KEEPS_ICONS = "icons";

/** By tab, the last one that was told on a connection. Both ends have the same. */
export type ToldIcons = Map<string, string>;

export const leaveOutIcons = (bench: Bench, told: ToldIcons): Bench =>
  withIcons(bench, (png, id) => {
    if (told.get(id) === png) return "";
    told.set(id, png);
    return png;
  });

export const putInIcons = (bench: Bench, told: ToldIcons): Bench =>
  withIcons(bench, (png, id) => {
    if (png) told.set(id, png);
    return png || (told.get(id) ?? "");
  });

const withIcons = (bench: Bench, change: (png: string, id: string) => string): Bench => ({
  ...bench,
  tabs: bench.tabs.map((tab) =>
    tab.kind === "web" && tab.icon ? { ...tab, icon: { ...tab.icon, png: change(tab.icon.png, tab.id) } } : tab,
  ),
});
