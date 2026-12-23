import { atom, getDefaultStore } from "jotai"

import type { Place } from "../../data/nodes"

/** `part`: how much of it is there, from 0 to 1. */
export type Upload = { name: string } & (
  | { state: "sends"; part: number; number: number; of: number }
  | { state: "done"; folder: string; of: number }
  | { state: "failed"; why: string }
)

/** What goes to each computer, by its id. Not of a component: a phone that is turned draws the page anew. */
export const uploadsAtom = atom<Partial<Record<string, Upload>>>({})

/** So small that the mouse and the keys, which go the same way, do not wait long behind one. */
const PART_BYTES = 128 * 1024
const DONE_MS = 6_000

type Run = { files: File[]; stopped: boolean }
const runs = new Map<string, Run>()

const show = (computer: string, upload: Upload | undefined) =>
  getDefaultStore().set(uploadsAtom, (now) => ({ ...now, [computer]: upload }))

/** Sends them to the person's Downloads there, one after the other, and after those that are on their way. */
export function sendFiles({ id = "", node }: Place, files: readonly File[]): void {
  const running = runs.get(id)
  if (running) return void running.files.push(...files)
  if (files.length === 0) return
  const run: Run = { files: [...files], stopped: false }
  runs.set(id, run)
  void send(id, node, run).finally(() => runs.delete(id))
}

async function send(computer: string, node: Pick<Place["node"], "request">, run: Run): Promise<void> {
  let name = ""
  let upload: string | undefined
  try {
    let folder = ""
    // More may be added meanwhile.
    for (const [i, file] of run.files.entries()) {
      name = file.name
      const tell = (part: number) => show(computer, { state: "sends", name, part, number: i + 1, of: run.files.length })
      tell(0)
      upload = await node.request("upload/start", { name, size: file.size })
      for (let at = 0; at < file.size && !run.stopped; at += PART_BYTES) {
        const bytes = new Uint8Array(await file.slice(at, at + PART_BYTES).arrayBuffer())
        await node.request("upload/part", { id: upload, data: bytes.toBase64() })
        tell(Math.min(1, (at + PART_BYTES) / file.size))
      }
      if (run.stopped) {
        await node.request("upload/cancel", { id: upload })
        return show(computer, undefined)
      }
      ;({ name, folder } = await node.request("upload/end", { id: upload }))
      upload = undefined
    }
    const done: Upload = { state: "done", name, folder, of: run.files.length }
    show(computer, done)
    setTimeout(() => {
      if (getDefaultStore().get(uploadsAtom)[computer] === done) show(computer, undefined)
    }, DONE_MS)
  } catch (error) {
    if (upload !== undefined) node.request("upload/cancel", { id: upload }).catch(() => {})
    show(computer, { state: "failed", name, why: error instanceof Error ? error.message : String(error) })
  }
}

/** Gives up what is on its way, or takes away what is said of the last. */
export function endUpload({ id = "" }: Place): void {
  const run = runs.get(id)
  if (run) run.stopped = true
  else show(id, undefined)
}
