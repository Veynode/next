import { useSyncExternalStore } from "react"

import type { Changes, GitScope, GitStatus, Where } from "../git"
import { call, connect, request } from "./host"
import { holdFieldsAt } from "./keyboard"

/** What the list shows: a comparison in Git, or what the agent said it changed. */
export type Scope = GitScope | "chat"

/** A file the agent changed in the conversation. `version`: another one has other texts. */
export type ChatFile = { path: string; isNew: boolean; added: number; deleted: number; version: string }
/** A part of a file that the agent changed, as it told the conversation. Only Veynode says these. */
export type ChatEdit = { oldText: string | null; newText: string }

/** A file that goes along with the next words of the chat, by its path on the computer, or what is selected in it. */
export type Given = { path: string; text?: string; lines?: readonly [number, number]; diff?: boolean }

export type View = {
  /** Null: the folder is in no repository. Undefined: nobody has said yet. */
  status: GitStatus | null | undefined
  /** Why there is no status. */
  error: string | undefined
  scope: Scope
  message: string
  /** The files that stay out of the commit. */
  left: ReadonlySet<string>
  /** Null: the host is still reading them. Undefined where it tells of no conversation. */
  edits: ChatFile[] | null | undefined
  /** There is a chat that takes files. Only Veynode says so. */
  takesFiles: boolean
}

/** After a failure, such as a connection that went. */
const AGAIN_MS = 3000

let view: View = {
  status: undefined,
  error: undefined,
  scope: "uncommitted",
  message: "",
  left: new Set(),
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

/** What the person sets. It outlives the page, which a browser may load again when its place on the screen changes. */
export function change(patch: Partial<Pick<View, "scope" | "message" | "left">>): void {
  show(patch)
  keep()
}

function keep(): void {
  const { scope, message, left } = view
  try {
    if (place) sessionStorage.setItem(place, JSON.stringify({ scope, message, left: [...left], sent }))
  } catch {
    // Without storage it is kept as long as the page.
  }
}

function recall(): void {
  try {
    const kept = JSON.parse(sessionStorage.getItem(place) ?? "null") as
      | (Pick<View, "scope" | "message"> & { left: string[]; sent?: typeof sent })
      | null
    if (!kept) return
    const { scope, message, left } = kept
    sent = kept.sent
    show({ scope, message, left: new Set(left) })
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
  scope !== "chat" ? `${view.status?.top}/${path}` : path.startsWith("/") ? path : `${where?.folder}/${path}`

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
export const act = async (tool: string, args: Record<string, unknown> = {}): Promise<void> =>
  hear(await ask<Changes>(tool, args))

/** Commits, and then the message has done its work. Null: every file. */
export async function commit(paths: string[] | null): Promise<void> {
  const { message, status } = view
  committing = true
  sent = { message, head: status?.commit ?? null }
  keep()
  try {
    await act("commit", { message, paths })
    // Not what was written meanwhile.
    if (view.message === message) show({ message: "" })
  } finally {
    committing = false
    sent = undefined
    keep()
  }
}

function hear(changes: Changes): void {
  if (changes.state === state && view.error === undefined) return
  state = changes.state
  const { status } = changes
  const listed = new Set(status?.uncommitted.files.map(({ path }) => path))
  const left = new Set([...view.left].filter((path) => listed.has(path)))
  show({ status, error: undefined })
  // The page that sent it is gone, and the commit was made.
  if (sent && !committing && status && status.commit !== sent.head) {
    const done = view.message === sent.message
    sent = undefined
    change(done ? { message: "" } : {})
  }
  if (left.size !== view.left.size) change({ left })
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
