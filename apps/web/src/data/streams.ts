import { BASE } from "./hosted"
import { Disconnected } from "./link"
import { type NodeStore, nodes } from "./node"

/** How much a node sends of a file at once (`readPart` there). An answer that is shorter is taken as it is. */
const PART = 1024 * 1024
/** So many parts stay, of all files together: Safari asks for the same bytes several times. */
const MOST_KEPT = 12
/** For so long a player waits for a connection that is gone. It says itself that it has nothing to play. */
const AWAY_MS = 60_000
/** The first visit: the worker is on its way. */
const WORKER_MS = 3000

/** What the worker asks a page for, and what it gets (router/service-worker.ts). `to`: the last byte that is wanted. */
type Ask = { stream: string; from: number; to?: number | undefined }
type Part = { data: ArrayBuffer; bytes: number; mimeType: string }

type StreamedFile = { sessionId: string; path: string; version: string; mimeType: string; bytes: number }

const files = new Map<string, StreamedFile>()
const names = new Map<string, string>()
/** Those whose last part did not come. */
const cutOff = new Set<string>()
/** The ones used last are at the end. */
const parts = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()

/**
 * An address that a player reads a file on the disk of the chat's computer from, as it needs it: the service worker
 * passes on here what is asked for. Null where there is none, such as over http: then all of the file has to come first.
 */
export async function streamOf(file: StreamedFile): Promise<string | null> {
  if (!(await (ready ??= isReady()))) {
    ready = undefined
    return null
  }
  const key = JSON.stringify([file.sessionId, file.path, file.version])
  const name = names.get(key) ?? crypto.randomUUID()
  names.set(key, name)
  files.set(name, file)
  return `${BASE}stream/${name}`
}

/** Whether a player of this address failed because the file did not come, and not for what is in it. */
export const didNotCome = (src: string): boolean => cutOff.has(src.slice(src.lastIndexOf("/") + 1))

let ready: Promise<boolean> | undefined

/** Whether there is a worker that knows of this. One from a build before does not, and a page loaded past it has none. */
async function isReady(): Promise<boolean> {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return false
  const { serviceWorker } = navigator
  if (!serviceWorker.controller)
    await new Promise<void>((resolve) => {
      serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true })
      setTimeout(resolve, WORKER_MS)
    })
  if (!serviceWorker.controller) return false
  const answer = await fetch(`${BASE}stream/`).catch(() => undefined)
  if (answer?.status !== 204) return false
  serviceWorker.addEventListener("message", ({ data, ports: [port] }: MessageEvent<Partial<Ask> | null>) => {
    const { stream, from = 0, to } = data ?? {}
    if (stream === undefined || !port) return
    void read(stream, from, to).then(
      (part) => {
        cutOff.delete(stream)
        port.postMessage(part, part ? [part.data] : [])
      },
      () => {
        cutOff.add(stream)
        port.postMessage(null)
      },
    )
  })
  return true
}

/** From this byte on, as much as there is in one part. */
async function read(name: string, from: number, to = Number.POSITIVE_INFINITY): Promise<Part | null> {
  const file = files.get(name)
  if (!file || from >= file.bytes) return null
  const start = from - (from % PART)
  const part = await partOf(name, file, start)
  const data = part.slice(from - start, Math.min(to + 1 - start, part.length)).buffer
  return data.byteLength === 0 ? null : { data, bytes: file.bytes, mimeType: file.mimeType }
}

function partOf(name: string, file: StreamedFile, from: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = `${name} ${from}`
  const part = parts.get(key) ?? bring(file, from)
  parts.delete(key)
  parts.set(key, part)
  part.catch(() => parts.get(key) === part && parts.delete(key))
  for (const old of parts.keys()) {
    if (parts.size <= MOST_KEPT) break
    parts.delete(old)
  }
  return part
}

async function bring({ sessionId, path, version }: StreamedFile, from: number): Promise<Uint8Array<ArrayBuffer>> {
  const until = Date.now() + AWAY_MS
  while (true) {
    const { node } = nodes.of(sessionId)
    try {
      return await node.parts.ofFile({ sessionId, path, version, from })
    } catch (error) {
      if (!(error instanceof Disconnected) || !(await isBack(node, until - Date.now()))) throw error
    }
  }
}

/** Waits until it is connected again, for no longer than this. */
function isBack(node: NodeStore, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const end = (is: boolean) => {
      clearTimeout(timer)
      leave()
      resolve(is)
    }
    const look = () => node.view().status === "online" && end(true)
    const timer = setTimeout(() => end(false), Math.max(0, ms))
    const leave = node.subscribe(look)
    // What failed may not be known there yet.
    setTimeout(look, 300)
  })
}
