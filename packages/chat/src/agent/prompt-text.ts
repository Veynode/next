import {
  LETTER,
  type Letter,
  nameOfSelection,
  type PageSelection,
  readLetter,
  readSelection,
  type SentSelection,
} from "@veynode/protocol"
import type { StickerKind } from "@veynode/ui"

import type { Ran, SentFile } from "./timeline"

/** What Claude Code or Codex writes in the person's name when they stop it. */
export const wasStopped = (text: string) =>
  /^\s*(?:\[Request interrupted by user(?: for tool use)?\]|<turn_aborted>[\s\S]*<\/turn_aborted>)\s*$/.test(text)

/** What Claude Code goes on with, in the person's name, when a talk has filled its context. */
export const wasSummarised = (text: string) =>
  /^\s*This session is being continued from a previous conversation/.test(text)

/** What was asked on the side, with `/btw` before it. Empty for the command alone, undefined for any other words. */
export const askedAside = (text: string) => /^\s*\/btw(?!\S)([\s\S]*)$/i.exec(text)?.[1]?.trim()

/** A text that Claude's own app takes for pasted. It ends where the same id is, and not at an end that was pasted. */
const PASTED = /^<pasted_content([^>\n]*)>([\s\S]*?)<\/pasted_content\1>\s*/gm
/** What was selected in a terminal, a file, a chat or a web page of Veynode's: see `writeSelection`. */
const SELECTED = /^<(terminal|file|chat|page|window)-selection(?: [^>\n]*)?>\n[\s\S]*?\n<\/\1-selection>\s*/gm
/** A command run with `!` in Claude Code, and what it printed: together, or in a message of its own. */
const SHELL =
  /^(?=<(?:bash|local-command)-)(?:<bash-input>([\s\S]*?)<\/bash-input>\s*)?(?:<(bash|local-command)-stdout>([\s\S]*?)<\/\2-stdout>\s*)?(?:<(bash|local-command)-stderr>([\s\S]*?)<\/\4-stderr>\s*)?/gm
/** The same in Codex. */
const CODEX_SHELL =
  /^<user_shell_command>\s*<command>\n?([\s\S]*?)\n?<\/command>\s*<result>\n?(?:[\s\S]*?^Output:\n)?([\s\S]*?)\n?<\/result>\s*<\/user_shell_command>\s*/gm
/** A slash command, as Claude Code keeps it. */
const COMMAND = /^(?:<command-(name|message|args)>[\s\S]*?<\/command-\1>\s*)+/gm
/** What was selected in Claude's own app: a piece of a terminal, or of an answer. */
const QUOTED = /^<!-- (?:attach(?:: ([^|>\n]+?))?|reply(?: \d+)?)[ \t]*(?:\|[^>\n]*)?-->\n((?:>.*(?:\n|$))+)\s*/gm
/** A comment on an Artifact: the frame is for the agent, the quote is what the person wrote. */
const COMMENT =
  /^\s*\[Artifact comment sent to Claude\][\s\S]*?^=== BEGIN ARTIFACT COMMENT (\w+) ===\n([\s\S]*?)\n?^=== END ARTIFACT COMMENT \1 ===[\s\S]*$/m
/** Codex puts the instructions of a folder before the first words, */
const INSTRUCTIONS = /^# AGENTS\.md instructions[^\n]*\s*<INSTRUCTIONS>[\s\S]*?<\/INSTRUCTIONS>\s*/gm
/** and both say in words where a picture is, which is drawn itself. */
const PICTURE = /^(?:\[Image: (?:source|original)\b[^\n]*\]|<image name=[^\n]*>|<\/image>)[ \t]*(?:\n|$)/gm
const PICTURE_MARK = /\[Image #\d+\]\s*/

/** They steer the model, beside what the person wrote. Nobody has to read them, unless there is nothing else. */
const STEERING = [
  "system-reminder",
  "local-command-caveat",
  "artifact-view-context",
  "preview-annotation-context",
  "cu_window_hints",
  "environment_context",
  "ide_opened_file",
  "veynode_context",
  "veynode_standing_context",
  "veynode_notice",
]
type Known = { is: string; sticker: StickerKind; name?: RegExp }
/** What an app or the agent sends in the person's name, and where in it is what it is about. */
const KNOWN: Record<string, Known> = {
  "ci-monitor-event": { is: "Pull request", sticker: "git", name: /\b([\w.-]+\/[\w.-]+ PR #\d+)/ },
  "cross-session-message": { is: "From another session", sticker: "newChat" },
  "side-sessions-event": { is: "Side sessions", sticker: "newChat" },
  "task-notification": { is: "Background task", sticker: "terminal", name: /<summary>([^<]+)<\/summary>/ },
  "scheduled-task": { is: "Scheduled task", sticker: "calendar" },
  ide_selection: { is: "Selected in the editor", sticker: "doc" },
}
/** One that is not known is told by the end of its name. */
const ADDED = "[a-z]\\w*[-_][\\w-]*(?:context|event|message|notification|reminder|conversation|summary)"
/** A block on lines of its own. */
const BLOCK = new RegExp(
  `^<(${["launch-selected-element", "pasted_content", ...STEERING, ...Object.keys(KNOWN)].join("|")}|${ADDED})` +
    // The last one is there when nothing is behind it on its line.
    `((?:\\s[^>\\n]*)?)>([\\s\\S]*?)</\\1[^>\\n]*>(?:[ \\t]*(?:\\n\\s*|$)()|)`,
  "gm",
)

/** Files at the beginning, as Claude Code names them: `@"/a folder/a.mov"` or `@/folder/a.mov`. In a sentence they are words. */
const FILE = /^\s*@(?:"([^"\n]+\.\w{1,8})"|([/~][^\s"]*\.\w{1,8}))(?=\s|$)/
/**
 * One that was dropped there is only its path. Its spaces are marked, but not always those of a screenshot. The two
 * escapes are what macOS calls a screenshot and a screen recording in Chinese.
 */
const DROPPED =
  /^\s*(~?\/(?:[^\s/\\]|\\ )+\/(?:(?:[^\s\\]|\\ )*\.\w{1,8}|(?:\S*\/)?(?:Simulator )?(?:Screen ?shot|Screen Recording|CleanShot|\u622a\u5c4f|\u5f55\u5c4f)[^\n/]*?\.(?:png|jpe?g|mov|mp4)))(?=\s|$)/i

const OF_LETTER: Record<Letter["kind"], string> = {
  began: "Began this chat",
  message: "Message from another chat",
  done: "Is done",
  failed: "Did not get through",
  stopped: "Was stopped",
  waiting: "Waits for you",
}

/** Without the empty lines around it. */
const bare = (text: string) => text.replace(/^(?:[ \t]*\n)+|\s+$/g, "")
const ENTITIES: Record<string, string> = { lt: "<", gt: ">", quot: '"', "#39": "'", amp: "&" }
const printed = (text = "") =>
  bare(
    text
      .replace(/<\/?persisted-output>\n?/g, "")
      .replace(/&(lt|gt|quot|#39|amp);/g, (_, name: string) => ENTITIES[name]!),
  )

function linesIn(text: string): string {
  const count = text.split("\n").length
  return count === 1 ? "1 line" : `${count} lines`
}

/** Which lines of a file were selected, or how many of a terminal or a chat. Of an element of a page, where it is written. */
export function detailOf(selection: SentSelection): string {
  if ("element" in selection) {
    const { tag, component, source } = selection.element
    const is = selection.comment ? (component ?? `<${tag}>`) : "Element"
    return [is, source?.replace(/^.*\//, "")].filter(Boolean).join(" · ")
  }
  if ("app" in selection) return selection.pictures ? `Picture${selection.text && " and text"}` : "Text in the window"
  if ("from" in selection) return `Quote · ${linesIn(selection.text)}`
  if ("title" in selection || !selection.lines) return linesIn(selection.text)
  const [first, last] = selection.lines
  return first === last ? `Line ${first}` : `Lines ${first}–${last}`
}

/** Undefined: the one of a file with its name. */
export function stickerOf(selection: SentSelection): StickerKind | undefined {
  if ("title" in selection) return "terminal"
  if ("app" in selection) return "monitor"
  if ("element" in selection) return "globe"
  return "from" in selection ? "doc" : undefined
}

/** For a person who opens it: what was said, and what went with it of the page. */
function wordsOf({ url, comment, element }: PageSelection): string {
  const { html, styles, size, window, ...rest } = element
  const about = { url, ...rest, size: size.join(" × "), window: window.join(" × "), ...styles, html }
  const lines = Object.entries(about).flatMap(([key, one]) => (one ? [`${key}: ${one}`] : []))
  return [...(comment ? [comment, ""] : []), ...lines].join("\n")
}

const firstLine = (text: string) => text.trim().split("\n", 1)[0]!

function shell(all: string, ...outputs: (string | undefined)[]): SentFile {
  const command = all.trim()
  const output = outputs.map(printed).filter(Boolean).join("\n")
  return { name: command || "Output", ran: { command, output, ...shortened(command, output) } }
}

/** Both are shown whole, or neither is. */
export function shortened(command: string, output: string): Pick<Ran, "short"> {
  const [first, begins] = [shortOf(command), shortOf(output)]
  return first || begins ? { short: { command: first ?? command, output: begins ?? output } } : {}
}

function element(whole: string, inside: string): SentFile {
  // Its file and line, without the folders and the column.
  const source = (/<source>([^<]+)<\/source>/.exec(inside) ?? /rendered-at="([^"]+)"/.exec(inside))?.[1]
  const tag = /<element tag="([^"]+)"/.exec(inside)?.[1]
  return {
    name: /<react name="([^"]+)"/.exec(inside)?.[1] ?? (tag ? `<${tag}>` : "Element"),
    opens: {
      as: "html",
      detail: source?.replace(/^.*\//, "").replace(/(:\d+):\d+$/, "$1") ?? "Selected element",
      text: whole.trim(),
    },
  }
}

const terminal = (name: string, text: string): SentFile => ({
  name,
  opens: { as: "terminal", sticker: "terminal", detail: linesIn(text), text },
})
const pasted = (text: string): SentFile => ({ name: "Pasted text", opens: { as: "text", detail: linesIn(text), text } })

/** `<my_own-event name="a">` is a, a my own event. */
function added(tag: string, attributes: string, inside: string): SentFile {
  const words = tag.replace(/[-_]+/g, " ")
  const known = KNOWN[tag]
  const is = known?.is ?? words.charAt(0).toUpperCase() + words.slice(1)
  const name = known?.name?.exec(inside)?.[1] ?? /\s(?:name|title)="([^"]+)"/.exec(attributes)?.[1]
  const text = inside.trim()
  return {
    name: name?.trim() ?? is,
    opens: { as: "text", sticker: known?.sticker, detail: name ? is : linesIn(text), text },
  }
}

function block(whole: string, tag: string, attributes: string, inside: string): SentFile {
  const text = bare(inside)
  if (tag === "launch-selected-element") return element(whole, inside)
  if (tag === "pasted_content") return pasted(text)
  return added(tag, attributes, inside)
}

/** Between the fences of a code block a text is only shown. */
const isCode = (all: string, at: number) => (all.slice(0, at).match(/^```/gm)?.length ?? 0) % 2 === 1

/**
 * The words the person wrote, and what goes with them: commands they ran, texts they pasted, elements of a page, files
 * that are only named, and what an app or the agent itself sent in their name. `picturesOf`: which of the pictures
 * belong to an element or a window, by the text of that.
 */
export function readPrompt(
  all: string,
  hasPictures = false,
  picturesOf: ReadonlyMap<string, number[][]> = new Map(),
): { text: string; files: SentFile[] } {
  const files: SentFile[] = []
  const steering: SentFile[] = []
  const take = (
    from: string,
    pattern: RegExp,
    read: (whole: string, ...parts: (string | undefined)[]) => SentFile | string | undefined,
  ) =>
    from.replace(pattern, (whole: string, ...rest: unknown[]) => {
      const at = rest.findIndex((one) => typeof one === "number")
      if (!whole || isCode(from, rest[at] as number)) return whole
      const taken = read(whole, ...(rest.slice(0, at) as (string | undefined)[]))
      if (typeof taken === "string") return taken
      if (taken) files.push(taken)
      return ""
    })

  // These first: what is in them is not looked through.
  let text = take(all, LETTER, (whole) => {
    const letter = readLetter(whole.trimEnd())
    if (!letter) return whole
    return {
      name: letter.from,
      opens: { as: "text", sticker: "newChat", detail: OF_LETTER[letter.kind], text: letter.text },
    }
  })
  text = take(text, PASTED, (_, _id, inside = "") => pasted(bare(inside)))
  text = take(text, SELECTED, (whole) => {
    const selection = readSelection(whole.trimEnd())
    if (!selection) return whole
    const name = nameOfSelection(selection)
    const text = "element" in selection ? wordsOf(selection) : selection.text
    if ("title" in selection) return terminal(name, text)
    const is = { sticker: stickerOf(selection), detail: detailOf(selection) }
    const pictures = picturesOf.get(whole.trimEnd())?.shift()
    return { name, ...(pictures && { pictures }), ...(text ? { opens: { as: "text", ...is, text } } : is) }
  })
  text = take(text, COMMENT, (whole, _, quoted) => {
    files.push({ name: "Artifact comment", opens: { as: "text", detail: "Artifact", text: whole.trim() } })
    return quoted!.replace(/^> ?/gm, "").trim()
  })
  text = take(text, INSTRUCTIONS, (whole) => {
    steering.push({ name: "AGENTS.md", opens: { as: "text", detail: "Instructions", text: whole.trim() } })
    return ""
  })
  text = take(text, SHELL, (_, input = "", _out, stdout, _err, stderr) => shell(input, stdout, stderr))
  text = take(text, CODEX_SHELL, (_, command = "", output) => shell(command, output))
  text = take(text, COMMAND, (whole) => {
    const part = (name: string) =>
      new RegExp(`<command-${name}>([\\s\\S]*?)</command-${name}>`).exec(whole)?.[1]?.trim()
    return `${[part("name") ?? part("message"), part("args")].filter(Boolean).join(" ")}\n`
  })
  text = take(text, QUOTED, (_, title, marked = "") => {
    const quoted = marked.replace(/^> ?/gm, "").trimEnd()
    const lines = linesIn(quoted)
    if (title && /terminal/i.test(title)) return terminal(title, quoted)
    return title
      ? { name: title, opens: { as: "text", detail: lines, text: quoted } }
      : { name: firstLine(quoted) || "Quote", opens: { as: "text", detail: `Quote · ${lines}`, text: quoted } }
  })
  text = take(text, BLOCK, (whole, tag = "", attributes = "", inside = "", alone) => {
    // On one line with words behind it: it is talked about.
    if (alone === undefined && !inside.includes("\n")) return whole
    const one = block(whole, tag, attributes, inside)
    if (!STEERING.includes(tag)) return one
    steering.push(one)
    return ""
  })
  text = text.replace(PICTURE, "")
  // Where they are only at the beginning, they say no more than the pictures above the words.
  const words = text.replace(/^\s*(?:\[Image #\d+\]\s*)+/, "")
  if (hasPictures && !PICTURE_MARK.test(words)) text = words

  for (let found = FILE.exec(text) ?? DROPPED.exec(text); found; found = FILE.exec(text) ?? DROPPED.exec(text)) {
    const path = (found[1] ?? found[2]!).replace(/\\ /g, " ")
    files.push({ name: path.replace(/^.*\//, ""), path })
    text = text.slice(found[0].length)
  }
  if (text === all) return { text, files }
  text = text.trim()
  // Something has to say why the agent began.
  return { text, files: text || files.length > 0 || hasPictures ? files : steering }
}

/** About 12 lines of a wide chat, and what is left of them when there are more. */
const MOST = { lines: 12, width: 900 }
const SHORT = { lines: 8, width: 600 }
/** Chinese, Japanese and Korean signs are as wide as two letters. */
const WIDE = /[\p{sc=Han}\p{sc=Hangul}\p{sc=Hiragana}\p{sc=Katakana}\u{3000}-\u{303f}\u{ff00}-\u{ff60}]/u

/** How much of a text fits, in signs. */
function fits(text: string, { lines, width }: typeof MOST): number {
  let end = 0
  for (const sign of text) {
    if (sign === "\n" && --lines === 0) return end
    width -= WIDE.test(sign) ? 2 : 1
    if (width < 0) return end
    end += sign.length
  }
  return end
}

/** The beginning of a text that is too long to be shown whole at once. */
export function shortOf(text: string): string | undefined {
  if (fits(text, MOST) === text.length) return undefined
  return `${text.slice(0, fits(text, SHORT)).trimEnd()}…`
}
