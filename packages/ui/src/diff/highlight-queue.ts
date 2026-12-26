import type { Coloured, Colours } from "./coloured"

export type Question = {
  extension: string
  text: string
  /** More of the text is coming. */
  growing: boolean
}
export type Answer = Colours | undefined
type Job = Question & { done: (coloured: Coloured | undefined) => void }

let startWorker: (() => Worker) | undefined
let worker: Worker | undefined
/** What is being coloured now. The others wait here and not in the worker, where they could not be taken back. */
let current: Job | undefined
let waiting: Job[] = []
const REST_MS = 30_000
let resting: ReturnType<typeof setTimeout> | undefined

/** From now on `highlight-worker.ts` colours code, started with this. Without it, and where it fails, the page does. */
export function highlightWith(start: () => Worker): void {
  startWorker = start
}

/** So many texts are kept with their colours: one that is drawn anew, such as to write in it, has them at once. */
const KEPT = 3
let kept: { extension: string; coloured: Coloured }[] = []

/** The colours of a text that was coloured a moment ago. */
export const colouredBefore = (extension: string, text: string): Coloured | undefined =>
  kept.find((one) => one.extension === extension && one.coloured.text === text)?.coloured

/** A text with its colours; undefined if it stays plain. */
export function colourLater(extension: string, text: string, growing = false): Promise<Coloured | undefined> {
  const known = colouredBefore(extension, text)
  if (known) return Promise.resolve(known)
  return new Promise((done) => {
    // Of a text that is being written only the last state counts: they come faster than they may be coloured.
    waiting = waiting.filter((job) => {
      const isBefore = job.growing && job.extension === extension && text.startsWith(job.text)
      if (isBefore) job.done(undefined)
      return !isBefore
    })
    waiting.push({ extension, text, growing, done })
    next()
  })
}

function next(): void {
  if (current) return
  clearTimeout(resting)
  current = waiting.shift()
  if (!current) return rest()
  const { extension, text, growing } = current
  worker ??= started()
  if (worker) worker.postMessage({ extension, text, growing } satisfies Question)
  else
    import("./highlight-engine")
      .then(({ colour }) => colour(extension, text, growing))
      .then(answer, () => answer(undefined))
}

/** With its languages it has some 30 MB in Safari, for as long as it is there. */
function rest(): void {
  resting = setTimeout(() => {
    worker?.terminate()
    worker = undefined
  }, REST_MS)
}

function answer(colours: Answer): void {
  const job = current
  current = undefined
  const coloured = job && colours && { ...colours, text: job.text }
  if (coloured && !job.growing) kept = [{ extension: job.extension, coloured }, ...kept].slice(0, KEPT)
  job?.done(coloured)
  next()
}

function started(): Worker | undefined {
  if (!startWorker) return undefined
  try {
    const one = startWorker()
    one.addEventListener("message", ({ data }: MessageEvent<Answer>) => answer(data))
    // It could not be loaded, or may not run here.
    one.addEventListener("error", () => {
      one.terminate()
      withoutWorker()
      if (current) waiting.unshift(current)
      current = undefined
      next()
    })
    return one
  } catch {
    withoutWorker()
    return undefined
  }
}

function withoutWorker(): void {
  startWorker = undefined
  worker = undefined
}
