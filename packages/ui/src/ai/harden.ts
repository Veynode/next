import type { Element, Root, RootContent } from "hast"
import { defaultRehypePlugins } from "streamdown/core"

import { pictureName } from "./response-blocks"

type Check = (tree: Root, file: { value: unknown }) => Root

/** A picture that is still being written. Streamdown looks for it in all of the text, each time it is asked. */
const UNFINISHED = "streamdown:incomplete-image"

/** What Markdown makes of its own. Only what is written on one of these can lead anywhere, not the element itself. */
const PLAIN = new Set(
  "p ul ol li strong em del code pre blockquote h1 h2 h3 h4 h5 h6 table thead tbody tr th td br hr".split(" "),
)

/** What the address of a link to a file begins with, once it is drawn. */
export const FILE = "#file="

/**
 * Links to files: `src/a.ts:12`, `/w/a.ts`, `~/a.ts`, `file:///w/a.ts`. This site has no page for them. Whoever shows the
 * text opens the file when its link is pressed, and has its address after `#file=`, as it was written. So it is one within
 * the page, and what a browser opens by itself, such as in a new tab, is a page that is there. A site that is written
 * without its protocol, `www.a.com`, gets one, or it would be a file as well.
 *
 * It comes before the sanitizing, which takes `file:` and `a.ts:` for protocols. After a `#` nothing is one.
 */
export function fileLinks() {
  const change = (parent: Root | Element) => {
    for (const node of parent.children) {
      if (node.type !== "element") continue
      const { src, alt } = node.properties
      // The node says no size for one that is written so, and without that a picture is a link.
      if (node.tagName === "img" && /^file:/i.test(String(src)))
        Object.assign(node, {
          tagName: "a",
          properties: { href: src },
          children: [{ type: "text", value: String(alt || pictureName) }],
        })
      const address = node.tagName === "a" ? String(node.properties.href ?? "") : ""
      const file = fileAt(address)
      if (isSite(address)) node.properties = { ...node.properties, href: hrefOf(address) }
      else if (file !== undefined) {
        const [only] = node.children
        const path = readable(file.replace(ROOT, "/"))
        // Where it leads, for a window that does not say so in a corner. Not once more what the link says itself.
        const title = only?.type === "text" && only.value === path ? undefined : path
        node.properties = { title, ...node.properties, href: FILE + file }
      }
      change(node)
    }
  }
  return (tree: Root): void => change(tree)
}

/** `www.a.com`, `a.com/b`, `a.com:8080`. Not `a.sh` or `a.org`: files are called so. */
const isSite = (address: string): boolean =>
  /^(?:www\.[\w-]+\.[\w.-]+|(?:[\w-]+\.)+(?:com|net|io|dev))(?:$|[:/?#])|^(?:[\w-]+\.)+org\//i.test(address.trim())

/** What a link to this address has as its `href`: the same, but of a file on the computer or of a site. */
export function hrefOf(address: string): string {
  if (isSite(address)) return `http://${address.trim()}`
  const file = fileAt(address)
  return file === undefined ? address : FILE + file
}

/** What an address from the root of the disk begins with, also where `/a` is one of the project. */
const ROOT = /^file:\/\/\//

/** The address of a file on the computer. Undefined: it leads elsewhere, or within the text. */
function fileAt(address: string): string | undefined {
  // Browsers leave some of these out, and then it may be the address of a protocol.
  if (/\p{Cc}/u.test(address)) return undefined
  const own = address.trim().replace(/^file:(?:\/\/(?:localhost)?)?\/(?!\/)/i, "file:///")
  if (own === "" || /^(?:#|\/\/)/.test(own)) return undefined
  // `a.ts:12` and `Makefile:12` are a line in a file, and no protocol.
  const name = /^([^/?#:]+):\d+(?::\d+|-\d+)?$/.exec(own)?.[1]
  const hasLine = name !== undefined && (name.includes(".") || /^[A-Z]\w*file$/.test(name))
  const isFile = hasLine || ROOT.test(own) || /^[a-z]:[\\/]/i.test(own) || !/^[a-z][a-z\d+.-]*:/i.test(own)
  return isFile ? own.replace(/%3a/gi, ":") : undefined
}

function readable(address: string): string {
  try {
    return decodeURIComponent(address)
  } catch {
    return address
  }
}

/**
 * Streamdown's check of links, pictures and all that is written on an element (`rehype-harden`), given only what it can
 * change. It copies every element and goes through a long list for each, and while an answer is written its last block
 * is read again with every few words: that was a third of the work, half of it in a table, where nothing is a link.
 *
 * It comes after the sanitizing. What is neither text nor in `PLAIN` it gets whole.
 */
export function harden(): Check {
  const [plugin, options] = defaultRehypePlugins.harden as unknown as [(options: unknown) => Check, unknown]
  const check = plugin(options)
  return (tree, file) => {
    const short = { value: String(file.value).includes(UNFINISHED) ? UNFINISHED : "" }
    const checked = (node: RootContent) => check({ type: "root", children: [node] }, short).children
    const within = (children: RootContent[]): RootContent[] =>
      children.flatMap((node) => {
        if (node.type === "text") return node
        if (node.type !== "element" || !PLAIN.has(node.tagName)) return checked(node)
        const own = Object.keys(node.properties).length > 0 ? checked({ ...node, children: [] }) : [node]
        for (const one of own) if (one.type === "element") one.children = within(node.children) as Element["children"]
        return own
      })
    return { type: "root", children: within(tree.children) }
  }
}
