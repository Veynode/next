import { useEffect, useState } from "react"
import type { PluginConfig } from "streamdown"

import { inStretches } from "./code-stretches"
import { type Coloured, type Token, tokensOf } from "./coloured"
import { colouredBefore, colourLater } from "./highlight-queue"
import { LANGUAGES } from "./languages"

export { type Coloured, type Token, tokensOf }

/** Syntax colour for diffs and for code in a message. Nothing that colours is in the first page. */

const extensionIn = (path: string) => path.split(".").pop()?.toLowerCase() ?? ""

/** The language a path is coloured in, or undefined to show it plain. */
export const languageOf = (path: string | undefined) => (path ? LANGUAGES[extensionIn(path)] : undefined)

const NONE: Coloured = {
  text: "",
  looks: [],
  starts: new Uint32Array(),
  upTo: new Uint32Array(),
  pieces: new Uint32Array(),
}
const colourSide = async (path: string, text: string | null | undefined): Promise<Coloured | undefined> =>
  text?.trim() ? colourLater(extensionIn(path), text) : NONE

export type HighlightedSides = { old: Coloured; new: Coloured }
type Side = string | null | undefined

function sidesBefore(path: string | undefined, oldText: Side, newText: Side): HighlightedSides | undefined {
  if (!path || !languageOf(path)) return undefined
  const [o, n] = [oldText, newText].map((text) => (text?.trim() ? colouredBefore(extensionIn(path), text) : NONE))
  return o && n && { old: o, new: n }
}

/**
 * Both sides of a file, coloured (`tokensOf` has their lines, by line number - 1), once their language
 * has loaded; undefined before that and for languages not listed, which show plain. Each side
 * is coloured whole, so a line keeps the colour it has in its file (a line inside a string or a
 * comment block stays one).
 */
export function useHighlightedSides(path: string | undefined, oldText: Side, newText: Side) {
  const [sides, setSides] = useState(() => sidesBefore(path, oldText, newText))
  useEffect(() => {
    const known = sidesBefore(path, oldText, newText)
    setSides(known)
    if (known || !path || !languageOf(path)) return
    let live = true
    void Promise.all([colourSide(path, oldText), colourSide(path, newText)]).then(([o, n]) => {
      if (live && o && n) setSides({ old: o, new: n })
    })
    return () => {
      live = false
    }
  }, [path, oldText, newText])
  return sides
}

type CodePlugin = NonNullable<PluginConfig["code"]>
type Highlighted = NonNullable<ReturnType<CodePlugin["highlight"]>>

/** A fence says "typescript" or "ts": both lead to the extension the table has. */
const extensionOf = (language: string) => {
  const name = language.toLowerCase()
  if (LANGUAGES[name]) return name
  if (name === "shell" || name === "console") return "sh"
  return Object.keys(LANGUAGES).find((extension) => LANGUAGES[extension] === name)
}

const KEPT = 200
const done = new Map<string, Highlighted>()

/** What was coloured last: mostly the block that is being written, as it was a moment ago. */
let last: { ext: string; coloured: Coloured } | undefined

/** A block before its answer comes: each line coloured as far as it was the last time, and plain after that. */
function soFar(ext: string | undefined, code: string): Highlighted {
  const before = ext && last?.ext === ext ? last.coloured : undefined
  return shown(code, (line, i) => {
    const known = (before && tokensOf(before, i)) ?? []
    const text = known.map(({ content }) => content).join("")
    if (!line.startsWith(text)) return [{ content: line }]
    return line === text && text ? known : [...known, { content: line.slice(text.length) }]
  })
}

const shown = (code: string, tokens: (line: string, i: number) => Token[]) =>
  ({ tokens: inStretches(code.split("\n"), tokens) }) as Highlighted

/** The same highlighter for the code blocks of Streamdown. */
export const codeHighlighter: CodePlugin = {
  name: "shiki",
  type: "code-highlighter",
  getSupportedLanguages: () => Object.keys(LANGUAGES) as ReturnType<CodePlugin["getSupportedLanguages"]>,
  getThemes: () => ["github-light", "github-dark-default"] as ReturnType<CodePlugin["getThemes"]>,
  supportsLanguage: (language) => extensionOf(language) !== undefined,
  highlight({ code, language, isIncomplete }, callback) {
    const ext = extensionOf(language)
    if (!ext) return soFar(undefined, code)
    const key = `${ext}\n${code}`
    const known = done.get(key)
    if (known) return known
    void colourLater(ext, code, isIncomplete).then((coloured) => {
      if (!coloured) return
      const result = shown(code, (_, i) =>
        (tokensOf(coloured, i) ?? []).map(({ content, color }) => ({ content, color })),
      )
      if (!isIncomplete) {
        // The oldest goes first.
        if (done.size >= KEPT) done.delete(done.keys().next().value ?? "")
        done.set(key, result)
      }
      last = { ext, coloured }
      callback?.(result)
    })
    // Not null: a block then stays as it was, and an answer that comes after more of its text is not taken any more.
    return soFar(ext, code)
  },
}
