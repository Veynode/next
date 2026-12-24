export type Point = { x: number; y: number }

/**
 * The fingers on the picture of a page, as Chromium takes them: numbered from 0. The numbers a browser gives them can be
 * any (Safari on an iPhone: -856797328), and Chromium leaves out a touch with one that is not small.
 */
export function fingersOn() {
  const down = new Map<number, Point & { id: number }>()
  return {
    put: (pointer: number, point: Point) => {
      const taken = new Set([...down.values()].map(({ id }) => id))
      let id = down.get(pointer)?.id ?? 0
      if (!down.has(pointer)) while (taken.has(id)) id++
      down.set(pointer, { id, ...point })
    },
    has: (pointer: number) => down.has(pointer),
    /** Whether it was there. */
    lift: (pointer: number) => down.delete(pointer),
    points: () => [...down.values()],
  }
}
