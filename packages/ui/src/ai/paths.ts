import type { Link, Nodes, Root } from "mdast"

/** Where in the file, after its path: `:12`, `:12:3`, `:12-20`, `#L12`, `#L12-L20`. */
const LINE = /(?::\d+(?::\d+|-\d+)?|#L\d+(?:-L?\d+)?)$/

/** Letters of any language, and what else is in names. `$` as in `$id.tsx`, but not a variable of a shell, `$HOME`. */
const NAME = /^(?:[\p{L}\p{N}\p{M}._+@%~-]|\$(?=[a-z]))+$/u
/** Folders of a router: `[id]`, `[...all]`, `(group)`. */
const ROUTE = /^(?:\[+(?:\.\.\.)?\$?[\w-]+\]+|\([\w-]+\))(?:\.\w+)*$/
const ENDING = /[^./]\.([a-z][a-z0-9]{0,9})$/i
/** Folders with an ending, and a version. */
const NO_FILE = /\.(?:app|framework|bundle|xcodeproj|xcworkspace|git|d)$|\d\.x$/i
/** The end of many names, and none by itself: `.d.ts`. */
const ONLY_ENDING = /^\.(?:d|lazy|test|spec|stories|module|config|min|gen)\.\w+$/

/** Endings that say by themselves that a name is a file's. Not those that a value or a method is often called: `console.log`. */
const FILES = new Set(
  (
    "ts tsx mts cts js jsx mjs cjs json jsonc json5 jsonl ndjson md mdx txt css scss less html xml svg yml yaml toml ini " +
    "conf csv tsv sh bash zsh fish ps1 py ipynb rb go rs java kt kts swift cc cpp hpp mm cs php lua sql dart ex exs vue " +
    "svelte astro graphql gql proto prisma gradle plist tf lock png jpg jpeg gif webp ico pdf docx xlsx pptx zip gz tar " +
    "wasm mp3 mp4 mov wav"
  ).split(" "),
)
/** With a line there is no doubt about these either. */
const FILES_WITH_LINES = new Set([...FILES, ..."c h m r log env diff patch cfg pl hs ml erl zig nim".split(" ")])
/** Nor in a folder about these. Others are there as well: `application/vnd.rar`, `net/http.Client`. */
const FILES_IN_FOLDERS = new Set([
  ...FILES_WITH_LINES,
  ...(
    "snap bak dat bin map tmpl tpl hbs ejs pug styl bat cmd mk cmake nix hcl bicep sol jl clj elm asm glsl wgsl rst adoc " +
    "tex rtf properties entitlements pbxproj xcconfig xib storyboard csproj sln resx gemspec podspec crt pem pub srt vtt " +
    "avif heic webm mkv ogg flac ttf otf woff woff2 db sqlite"
  ).split(" "),
])
/** Names that are files' without an ending of these. */
const NAMED =
  /^(?:(?:Make|Docker|Gem|Rake|Proc|Brew|Pod|Just|Jenkins|Vagrant|Caddy)file|go\.(?:mod|sum|work)|[\w-]{2,}\.c|\.env(?:\.\w+)*|\.(?:git|docker|npm|eslint|prettier)ignore|\.git(?:attributes|modules)|\.(?:editorconfig|npmrc|nvmrc|zshrc|bashrc|prettierrc|eslintrc))$/

/** Called like files: libraries, also as `owner/name`, sites, and values. */
const LIBRARY = new RegExp(
  "^(?:node|deno|bun|io|next|nuxt|vue|react|preact|angular|ember|backbone|solid|alpine|express|nest|three|d3|chart|" +
    "moment|day|p5|pixi|phaser|babylon|discord|electron|knockout|require|underscore|lodash|jquery|handlebars|mustache|" +
    "highlight|pdf)\\.js$",
  "i",
)
const VALUE =
  /^(?:(?:res|resp|response|req|request|body)\.json|history\.go|bun\.sql|(?:docs|crates)\.rs|(?:bun|brew|astral|esm|deno)\.sh)$/i
/** What may be the site that an address begins with. */
const SITE = /^(?:(?:[\w-]+\.)+[a-z]{2,}|\d+(?:\.\d+)+|localhost)$/i

/**
 * Whether what an answer has as code is the path of a file. Strict: what may be something else is not one, since a link
 * that leads nowhere is worse than none.
 */
export function isFilePath(code: string): boolean {
  if (code.length > 400) return false
  const line = LINE.exec(code)?.[0] ?? ""
  const path = code.slice(0, code.length - line.length)
  const own = path.slice(path.lastIndexOf("/") + 1)
  const ending = ENDING.exec(path)?.[1]?.toLowerCase() ?? ""
  const isNamed = NAMED.test(own)
  if (!isNamed && (ending === "" || NO_FILE.test(path) || ONLY_ENDING.test(own))) return false
  if (!path.includes("/")) {
    if (isNamed) return true
    // `[id].tsx` and `$id.tsx`.
    if (/^[[$]/.test(path)) return (ROUTE.test(path) || NAME.test(path)) && /\.[jt]sx$/.test(path)
    return (
      NAME.test(path) &&
      !/^[-@~]/.test(path) &&
      !LIBRARY.test(path) &&
      !VALUE.test(path) &&
      (line ? FILES_WITH_LINES : FILES).has(ending)
    )
  }
  // `/Users/x`, `~/x`, `./x`, `../../x`, or `x`.
  const start = /^(?:~?\/|(?:\.\.?\/)+)?/.exec(path)![0]
  const folders = path.slice(start.length).split("/")
  const [first = ""] = folders
  if (start === "") {
    if (SITE.test(first) || /^[-@~$]/.test(first)) return false
    if (folders.length === 2 && LIBRARY.test(own)) return false
    if (!isNamed && !FILES_IN_FOLDERS.has(ending)) return false
  }
  // `/robots.txt` and `/api/users.json` are of a site.
  if (start === "/" && (folders.length === 1 || /^(?:api|v\d+)$/.test(first))) return false
  // Spaces only where a command cannot be meant: `/Users/x/Application Support/a.json`, not `/bin/cat a.json`.
  const spaced = start === "/" || start === "~/"
  return folders.every((name) => {
    if (name === ".." || name === ".") return false
    if (NAME.test(name)) return !name.startsWith("...") && !name.startsWith("-")
    if (ROUTE.test(name)) return true
    return (
      spaced && /^[^a-z\s-]/.test(name) && name.split(" ").every((word) => NAME.test(word) && !word.startsWith("-"))
    )
  })
}

/** The path as it is written. What an address would lose or read as something else is escaped; `decodeURIComponent` gives it back. */
const addressOf = (path: string): string => path.replace(/[% :]/g, encodeURIComponent)

/** For remark: a file's path in inline code is a link to it. In what is a link already, also one in HTML, it stays code. */
export function linkPaths() {
  let isInLink = false
  const linked = <T extends Nodes>(node: T): T | Link => {
    if (node.type === "html") {
      const last = [...node.value.matchAll(/<(\/?)a\b/gi)].at(-1)
      if (last) isInLink = last[1] === ""
    }
    if (node.type === "inlineCode" && !isInLink && isFilePath(node.value))
      return {
        type: "link",
        url: addressOf(node.value),
        children: [{ type: "text", value: node.value }],
        ...(node.position && { position: node.position }),
      }
    if (node.type === "link" || node.type === "linkReference" || !("children" in node)) return node
    return Object.assign(node, { children: node.children.map(linked) })
  }
  return (tree: Root): void => {
    isInLink = false
    linked(tree)
  }
}

/**
 * While an answer is written, code at its end that may be a path waits until it is closed. Before that nobody knows which
 * one it is: `log.c`, `log.cs` and `log.css` would be links one after the other. And as code it is wider than as a link,
 * so a line that it makes too long would come and go.
 */
export function withoutOpenPath(text: string): string {
  const from = text.lastIndexOf("\n\n") + 1
  let open: RegExpExecArray | undefined
  for (const ticks of text.slice(from).matchAll(/`+/g)) {
    if (!open) open = ticks
    else if (ticks[0] === open[0]) open = undefined
  }
  if (open?.[0] !== "`") return text
  const at = from + open.index
  const code = text.slice(at + 1)
  // Only a path from the root on may have spaces in it.
  const mayBePath = code.length <= 400 && (!/\s/.test(code) || /^~?\/[^\n]*$/.test(code))
  const inBlock = () => (text.match(/^ *(?:```|~~~)/gm)?.length ?? 0) % 2 === 1
  if (!mayBePath || inBlock()) return text
  // With what is open around it, and with the sign of a list: alone under a line of words that makes a heading of it.
  return text
    .slice(0, at)
    .replace(/[*_~[(]+$/, "")
    .replace(/(^|\n)[ \t]*(?:[-*+]|\d+[.)])[ \t]*$/, "$1")
}
