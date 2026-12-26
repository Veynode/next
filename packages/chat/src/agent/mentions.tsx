import { type FarMention, type Mention as Named, mentionPattern } from "@veynode/protocol"
import { AppSticker, fileSticker, Mention, ShiningText, Sticker, type StickerKind } from "@veynode/ui"
import { createContext, type ReactNode, use } from "react"

const kinds: Record<Exclude<Named["kind"], "server">, StickerKind> = {
  terminal: "terminal",
  web: "globe",
  desktop: "monitor",
  computer: "monitor",
  app: "monitor",
  chat: "newChat",
}

/** Draws the icon of what is named after an @. Without one it is that of its kind. */
export const MentionIconContext = createContext(({ kind, name, of }: Named, size: number): ReactNode =>
  kind === "server" ? (
    <AppSticker name={of ?? name} size={size} flat={false} />
  ) : (
    <Sticker kind={kinds[kind]} size={size} flat={false} />
  ),
)

export type Found<T> = { from: number; to: number } & (
  | { known: T; path?: undefined }
  | { known?: undefined; path: string }
)

/** As `pathMention` writes it. */
const PATH = /(?<![\w@./-])@(?:"([^"\n]+)"|([^\s@"]+))/g

/** A package and a person are written so too: only what has the ending of a file, or is a folder with its slash. */
const isPath = (path: string) => path.endsWith("/") || /\/[^/]*\.\w+$/.test(path) || fileSticker(path) !== "doc"

/** The names after an @ in a text, in their order: those that are known (`name` in any letters), and paths. */
export function mentionsIn<T extends { name: string }>(text: string, known: T[]): Found<T>[] {
  if (!text.includes("@")) return []
  const found: Found<T>[] = []
  if (known.length > 0) {
    const byName = new Map(known.toReversed().map((one) => [one.name.toLowerCase(), one]))
    for (const { 0: all, 1: name, index } of text.matchAll(mentionPattern(byName.keys()))) {
      const one = byName.get(name!.toLowerCase())
      if (one) found.push({ from: index, to: index + all.length, known: one })
    }
  }
  for (const { 0: all, 1: quoted, 2: plain = "", index } of text.matchAll(PATH)) {
    const path = quoted ?? plain.replace(/[.,;:!?)\]}'。，、；：！？）]+$/, "")
    if (!isPath(path) || found.some(({ from }) => from === index)) continue
    found.push({ from: index, to: index + (quoted === undefined ? path.length + 1 : all.length), path })
  }
  return found.toSorted((a, b) => a.from - b.from)
}

/**
 * What the words name on other computers. What is offered under a name now goes before what it was when it was `noted`:
 * the person sees that one.
 */
export function farIn(
  text: string,
  offered: { name: string; far?: FarMention | undefined }[],
  noted: FarMention[] = [],
): FarMention[] {
  const all = mentionsIn(text, [...offered, ...noted.map((far) => ({ name: far.name, far }))])
  return [...new Set(all.flatMap(({ known }) => known?.far ?? []))]
}

export const PathIcon = ({ path, size }: { path: string; size: number }) => (
  <Sticker kind={path.endsWith("/") ? "folder" : fileSticker(path)} size={size} flat={false} />
)

/** Over the @, which is about as wide. */
const SIZE = 14

/** What the person said: names with their icons, and the words that shine. */
export function SaidText({ text, mentions, words }: { text: string; mentions: Named[]; words: RegExp | undefined }) {
  const iconOf = use(MentionIconContext)
  const found = mentionsIn(text, mentions)
  let at = 0
  const parts = found.map(({ from, to, known, path }) => {
    const before = text.slice(at, from)
    at = to
    return [
      <ShiningText key={`${from} before`} text={before} words={words} />,
      <Mention key={from} icon={known ? iconOf(known, SIZE) : <PathIcon path={path} size={SIZE} />}>
        {text.slice(from + 1, to)}
      </Mention>,
    ]
  })
  return (
    <>
      {parts}
      <ShiningText text={text.slice(at)} words={words} />
    </>
  )
}
