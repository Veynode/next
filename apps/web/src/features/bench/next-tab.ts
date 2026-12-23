/** The tab that comes to the front when these close: the one to the right of the one in front, or the last. */
export function nextTab(tabs: readonly string[], front: string | undefined, closing: readonly string[]) {
  const left = tabs.filter((id) => !closing.includes(id))
  if (front === undefined || !closing.includes(front)) return front
  return tabs.slice(tabs.indexOf(front)).find((id) => left.includes(id)) ?? left.at(-1)
}

/** Where a tab goes among all of them, when the person drops it at `to` among those that are shown. */
export function placeAmongAll(all: readonly string[], shown: readonly string[], id: string, to: number): number {
  const others = all.filter((one) => one !== id)
  const next = shown.filter((one) => one !== id)[to]
  return next === undefined ? others.length : others.indexOf(next)
}

/** The same where the strip has those of others too: its place among its `own`, which stand together. */
export const placeAmongOwn = (strip: readonly string[], own: readonly string[], id: string, to: number): number =>
  strip
    .filter((one) => one !== id)
    .toSpliced(to, 0, id)
    .filter((one) => own.includes(one))
    .indexOf(id)
