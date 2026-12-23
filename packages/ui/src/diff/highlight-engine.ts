import type { GrammarState, LanguageRegistration } from "shiki/core"

import { type Colours, Colouring } from "./coloured"
import type { Highlighter } from "./highlight-core"
import { LANGUAGES } from "./languages"

/**
 * Colours code with shiki. The core, the JavaScript regex engine (no WebAssembly), both themes and each language load
 * the first time one is needed, and are shared by everything after that.
 */

/** An MCP App has a promise in their place, see its vite.config.ts: its page is one file, and too large with all of them. */
const LOADERS: Record<string, () => Promise<{ default: LanguageRegistration[] | Promise<LanguageRegistration[]> }>> = {
  typescript: () => import("shiki/langs/typescript.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  swift: () => import("shiki/langs/swift.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  shellscript: () => import("shiki/langs/shellscript.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
}

/** Shiki has the same grammar three times, under different names. */
const SAME: Record<string, string> = { tsx: "javascript", jsx: "javascript" }

let highlighter: Promise<Highlighter> | undefined
const loaded = new Map<string, Promise<void>>()

/**
 * So many characters are coloured at a time, up to the end of a line: what makes tokens takes 100 times as much memory
 * meanwhile, and a page that has no worker goes on in between.
 */
const PART = 20_000
const others = () => new Promise((done) => setTimeout(done))

/**
 * The colours of `text` as a file with this extension; undefined for one that is not in the table. `growing`: more of it
 * is coming, and what is coloured now is kept for then.
 */
export async function colour(extension: string, text: string, growing = false): Promise<Colours | undefined> {
  const language = LANGUAGES[extension]
  const name = language && (SAME[language] ?? language)
  const load = name && LOADERS[name]
  if (!load) return undefined
  const shiki = await (highlighter ??= import("./highlight-core").then((core) => core.start()))
  if (!loaded.has(name)) {
    const loading = load().then(async (m) => shiki.load(...(await m.default)))
    loaded.set(name, loading)
    // Without a connection it could not come. The next text asks again.
    loading.catch(() => loaded.delete(name))
  }
  await loaded.get(name)
  const whole: Whole =
    before?.name === name && text.startsWith(before.text)
      ? before
      : { name, text: "", colouring: new Colouring(), state: undefined }
  const paint = (part: string) => {
    const from = whole.text.length
    const { lines, state } = shiki.tokens(part, name, whole.state)
    for (const line of lines) {
      const [first] = line
      const pieces = line.map(({ content, offset, variants: { light, dark } }) => ({
        end: from + offset + content.length,
        look: {
          color: light?.color && dark?.color && `light-dark(${light.color}, ${dark.color})`,
          fontStyle: light?.fontStyle,
        },
      }))
      whole.colouring.add(first?.content ? pieces : [], first?.content ? from + first.offset : 0)
    }
    return state
  }
  const last = text.lastIndexOf("\n") + 1
  while (whole.text.length < last) {
    const end = text.indexOf("\n", Math.min(whole.text.length + PART, last - 1)) + 1
    // Without its last break: that would be another line, an empty one.
    whole.state = paint(text.slice(whole.text.length, end).replace(/\r?\n$/, ""))
    whole.text = text.slice(0, end)
    if (end < last && typeof document !== "undefined") await others()
  }
  const { colouring } = whole
  const { lines } = colouring
  paint(text.slice(last))
  const { colours } = colouring
  colouring.cut(lines)
  before = growing ? whole : undefined
  return colours
}

/**
 * The whole lines of a block that is being written, and how the grammar stood after them. It comes again with each of
 * its words, and only what is new of it is coloured.
 */
type Whole = { name: string; text: string; colouring: Colouring; state: GrammarState | undefined }
let before: Whole | undefined
