import { useSyncExternalStore } from "react"

import type {
  Changes,
  GitChanges,
  GitCommitOf,
  GitFile,
  GitLogOf,
  GitPart,
  GitScope,
  GitSide,
  GitStatus,
  GitText,
  Moved,
  Where,
} from "../git"
import { chooseFile, partOf, stillLeft, takesAll } from "./blocks"
import { call, connect, request } from "./host"
import { holdFieldsAt } from "./keyboard"

/** What a list of files shows: a comparison in Git, or what the agent said it changed. */
export type Scope = GitSide | "chat"
/** What the page shows. */
export type Tab = GitScope | "chat" | "history" | "stashes"
/** What the history is of. */
export type LogOf = Pick<GitLogOf, "ref" | "path"> & {
  /** The file's lines instead, each with its commit. */
  blame?: boolean | undefined
}

/** A file the agent changed in the conversation. `version`: another one has other texts. */
export type ChatFile = { path: string; isNew: boolean; added: number; deleted: number; version: string }
/** A part of a file that the agent changed, as it told the conversation. Only Veynode says these. */
export type ChatEdit = { oldText: string | null; newText: string }

/** A file that goes along with the next words of the chat, by its path on the computer, or what is selected in it. */
export type Given = { path: string; text?: string; lines?: readonly [number, number]; diff?: boolean }

export type View = {
  /** Null: the folder is in no repository. Undefined: nobody has said yet. */
  status: GitStatus | null | undefined
  hasGit: boolean
  /** Why there is no status. */
  error: string | undefined
  scope: Tab
  log: LogOf
  /** The commit that is open, by its name, or in full the branch that this one is compared with. */
  opened: string | undefined
  /** The stash that is open, by its name. */
  stash: string | undefined
  message: string
  /** The last commit, while the next one is to take its place. `was`: what it says. `draft`: what was written before. */
  amend: { commit: string; was: string; draft: string } | undefined
  /** The files that stay out of the commit. */
  left: ReadonlySet<string>
  /** Of files that go in only in part: the changes that stay out, by their lines (`blocksOf`). */
  leftBlocks: ReadonlyMap<string, readonly string[]>
  /** Null: the host is still reading them. Undefined where it tells of no conversation. */
  edits: ChatFile[] | null | undefined
  /** There is a chat that takes files. Only Veynode says so. */
  takesFiles: boolean
}

/** After a failure, such as a connection that went. */
const AGAIN_MS = 3000

let view: View = {
  status: undefined,
  hasGit: true,
  error: undefined,
  scope: "uncommitted",
  log: { ref: null },
  opened: undefined,
  stash: undefined,
  message: "",
  amend: undefined,
  left: new Set(),
  leftBlocks: new Map(),
  edits: undefined,
  takesFiles: false,
}
let where: Where | undefined
/** What the person's own words are kept under: two chats in one folder have their own. */
let place = ""
/** A commit on its way, with what was the last one before it. The page may load again before the answer comes. */
let sent: { message: string; head: string | null } | undefined
let committing = false
let state: string | undefined
const listeners = new Set<() => void>()

export const read = (): View => view
export const useView = (): View =>
  useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, read)

const show = (patch: Partial<View>) => {
  view = { ...view, ...patch }
  for (const listener of listeners) listener()
}

type Chosen = "scope" | "log" | "opened" | "stash" | "message" | "amend" | "left" | "leftBlocks"

/** What the person sets. It outlives the page, which a browser may load again when its place on the screen changes. */
export function change(patch: Partial<Pick<View, Chosen>>): void {
  show(patch)
  keep()
}

function keep(): void {
  const { scope, log, opened, stash, message, amend, left, leftBlocks } = view
  const kept: Kept = { scope, log, opened, stash, message, amend, left: [...left], leftBlocks: [...leftBlocks], sent }
  try {
    if (place) sessionStorage.setItem(place, JSON.stringify(kept))
  } catch {
    // Without storage it is kept as long as the page.
  }
}

type Kept = Pick<View, Exclude<Chosen, "left" | "leftBlocks">> & {
  left: string[]
  leftBlocks?: [string, readonly string[]][]
  sent?: typeof sent
}

function recall(): void {
  try {
    const kept = JSON.parse(sessionStorage.getItem(place) ?? "null") as Kept | null
    if (!kept) return
    const { left, leftBlocks, sent: before, ...rest } = kept
    sent = before
    show({ ...rest, left: new Set(left), leftBlocks: new Map(leftBlocks) })
  } catch {
    // As above.
  }
}

/** Asks a tool about this folder. */
export const ask = <Result>(tool: string, args: Record<string, unknown> = {}): Promise<Result> =>
  call(tool, { ...where, ...args })

/** What the agent changed in one of the files it is told of. The host has it. */
export const readEdits = async (path: string): Promise<ChatEdit[]> =>
  ((await request("veynode/edits", { path })) as { edits: ChatEdit[] }).edits

/** Where a file of a list is on the computer. The conversation says where in its folder, or all of it. */
export const placeOf = (path: string, scope: Scope): string =>
  scope !== "chat" ? `${view.status?.top}/${path}` : /^\/|^[a-z]:\//i.test(path) ? path : `${where?.folder}/${path}`

/** Puts them into the chat's composer. */
export const addToContext = async (files: Given[]): Promise<void> =>
  void (await request("veynode/add-files", { files }))

/** Its texts were read. The host only adds up its edits: a line that was changed twice counts twice there. */
export function counted(path: string, version: string, counts: Pick<ChatFile, "added" | "deleted">): void {
  const edits = view.edits?.map((file) =>
    file.path === path && file.version === version ? { ...file, ...counts } : file,
  )
  if (edits) show({ edits })
}

/** Has a tool change something, and shows how the repository is after that. */
export async function act(tool: string, args: Record<string, unknown> = {}): Promise<Moved | undefined> {
  const changes = await ask<Changes>(tool, args)
  hear(changes)
  return changes.moved
}

/** The message has done its work. What was written before the last commit was opened again is back. */
const committed = (): Partial<View> => ({ message: view.amend?.draft ?? "", amend: undefined })

/** The files that are not left out. Null: all there are, which may be more than are listed. */
function chosen(changes: GitChanges): GitFile[] | null {
  const { files, total } = changes
  return files.length < total && takesAll(view, changes) ? null : files.filter(({ path }) => !view.left.has(path))
}

/** Where the changes are that go in is looked up now: a file may be another one than when they were chosen. */
async function chosenParts(files: GitFile[]) {
  const parts = await Promise.all(
    files.map(async (file) => {
      const { path } = file
      const out = view.leftBlocks.get(path)
      if (!out) return "all"
      const { part, gone } = partOf(file, await ask<GitText>("text", { scope: "uncommitted", path }), out)
      if (gone.length === 0) return part
      // It may only be written in another way now, and then it goes in: the person has to see that first.
      const still = out.filter((key) => !gone.includes(key))
      change(chooseFile(view, path, true, still))
      throw new Error(`A change that you left out of ${path} is another one now. Look at what goes in`)
    }),
  )
  return {
    paths: files.filter((_, i) => parts[i] === "all").map(({ path }) => path),
    parts: parts.filter((part): part is GitPart => typeof part === "object"),
  }
}

/** What is still there of files that went in part stays out as a whole. */
function leaveRest(parts: GitPart[]): void {
  const partly = parts.map(({ path }) => path)
  const leftBlocks = new Map([...view.leftBlocks].filter(([path]) => !partly.includes(path)))
  change({ left: new Set([...view.left, ...partly]), leftBlocks })
}

/** Commits what is chosen, and then the message has done its work. */
export async function commit(): Promise<void> {
  const { message, status, amend } = view
  if (!status) return
  committing = true
  sent = { message, head: status.commit }
  keep()
  try {
    const files = chosen(status.uncommitted)
    const { paths, parts } = files ? await chosenParts(files) : { paths: null, parts: [] }
    if (!amend && paths?.length === 0 && parts.length === 0) throw new Error("Nothing is chosen to commit")
    await act("commit", { message, paths, parts, amend: amend?.commit, on: status.branch } satisfies GitCommitOf)
    // Not what was written meanwhile.
    show(view.message === message ? committed() : { amend: undefined })
    leaveRest(parts)
  } finally {
    committing = false
    sent = undefined
    keep()
  }
}

/** Puts the chosen files aside, under the message if there is one. */
export async function stash(): Promise<void> {
  const { message, status } = view
  if (!status) return
  const files = chosen(status.uncommitted)
  const { paths, parts } = files ? await chosenParts(files) : { paths: null, parts: [] }
  if (paths?.length === 0 && parts.length === 0) throw new Error("Nothing is chosen to stash")
  await act("stash", { message: message.trim(), paths, parts })
  if (view.message === message) change({ message: "" })
  leaveRest(parts)
}

/** The next commit takes the place of the last one, and starts with what that says; or it does not any more. */
export function amendLast(on: boolean): void {
  const { status, message, amend } = view
  if (!on) change({ message: amend && message !== amend.was ? message : (amend?.draft ?? message), amend: undefined })
  else if (status?.commit && !amend)
    change({ message: status.message, amend: { commit: status.commit, was: status.message, draft: message } })
}

/** A file that is as before stays the same object, and is not drawn again: in a long list that takes a while. */
function asKnown<Of extends GitChanges | null>(before: GitChanges | null | undefined, now: Of): Of {
  if (!before || !now) return now
  const known = new Map(before.files.map((file) => [JSON.stringify(file), file]))
  return { ...now, files: now.files.map((file) => known.get(JSON.stringify(file)) ?? file) }
}

function hear(changes: Changes): void {
  if (changes.state === state && view.error === undefined) return
  state = changes.state
  const status = changes.status && {
    ...changes.status,
    uncommitted: asKnown(view.status?.uncommitted, changes.status.uncommitted),
    wholeBranch: asKnown(view.status?.wholeBranch, changes.status.wholeBranch),
  }
  const { left, leftBlocks } = stillLeft(view, view.status, status)
  show({ status, hasGit: changes.hasGit !== false, error: undefined })
  // The page that sent it is gone, and the commit was made.
  if (sent && !committing && status && status.commit !== sent.head) {
    const done = view.message === sent.message
    sent = undefined
    change(done ? committed() : { amend: undefined })
  }
  // Somebody else made another one meanwhile.
  if (view.amend && !committing && status?.commit !== view.amend.commit) amendLast(false)
  if (left.size !== view.left.size || leftBlocks.size !== view.leftBlocks.size) change({ left, leftBlocks })
}

/** Only Veynode says when it does not show this page. */
let shown = true
let look = () => {}
document.addEventListener("visibilitychange", () => look())

/** Until the page is seen again. Out of sight nobody needs the news. */
const seen = () =>
  new Promise<void>((resolve) => {
    look = () => shown && !document.hidden && resolve()
    look()
  })

/** Asks for news, over and over: each answer comes when there is some. */
async function follow(): Promise<never> {
  for (;;) {
    await seen()
    try {
      hear(await ask<Changes>("changes", state === undefined ? {} : { known: state }))
    } catch (error) {
      // What is known stays.
      if (view.status === undefined) show({ error: (error as Error).message })
      await new Promise((resolve) => setTimeout(resolve, AGAIN_MS))
    }
  }
}

export function start(): void {
  void connect({
    onInput: (input) => {
      if (where) return
      where = { folder: String(input.folder) }
      place = String(input.chat ?? input.folder)
      recall()
      void follow()
    },
    onContext: (context) => {
      if (context.theme) document.documentElement.classList.toggle("dark", context.theme === "dark")
      // The accent the person chose: what Veynode draws a focused field with.
      const { variables } = (context.styles ?? {}) as { variables?: Record<string, string> }
      const accent = variables?.["--color-ring-primary"]
      if (accent) document.documentElement.style.setProperty("--primary", accent)
      const { bottom } = (context.safeAreaInsets ?? {}) as { bottom?: number }
      if (bottom !== undefined) document.documentElement.style.setProperty("--inset-bottom", `${bottom}px`)
      const middle = context["veynode/field-middle"]
      if (typeof middle === "number") holdFieldsAt(middle)
      if (typeof context["veynode/shown"] === "boolean") {
        shown = context["veynode/shown"]
        look()
      }
      const takesFiles = context["veynode/takes-files"]
      if (typeof takesFiles === "boolean") show({ takesFiles })
      const edits = context["veynode/edits"]
      if (Array.isArray(edits)) {
        const known = new Map(view.edits?.map((file) => [`${file.version} ${file.path}`, file]))
        show({ edits: (edits as ChatFile[]).map((file) => known.get(`${file.version} ${file.path}`) ?? file) })
      } else if (edits === null && !view.edits) show({ edits: null })
    },
  })
}
