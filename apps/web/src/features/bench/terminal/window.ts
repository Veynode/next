/**
 * A program that has the whole screen keeps its size while the keyboard is up, and the page shows a part of it: the
 * window. Told to be half as high, an agent would leave out half of its question, and draw everything twice each time
 * the keyboard comes and goes. All in px; `top` is how much of the program is above the window.
 */
export type Window = { top: number; height: number; whole: number }

const lowest = ({ height, whole }: Omit<Window, "top">) => Math.max(0, whole - height)

/** Where the window is when the program has drawn: at its end, unless the line that is typed in is not there. */
export function follow(window: Window, line: { top: number; height: number } | undefined): number {
  const end = lowest(window)
  const shows = (top: number) => !line || (line.top >= top && line.top + line.height <= top + window.height)
  if (shows(end)) return end
  const now = Math.min(window.top, end)
  if (shows(now)) return now
  return Math.max(0, Math.min(line!.top + line!.height / 2 - window.height / 2, end))
}

/** A finger moves the window first, and the program with what is `left`. */
export function drag(window: Window, px: number): { top: number; left: number } {
  const top = Math.max(0, Math.min(window.top + px, lowest(window)))
  return { top, left: px - (top - window.top) }
}
