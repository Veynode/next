import type { Element, Root, RootContent } from "hast"
import { defaultRehypePlugins } from "streamdown/core"

type Check = (tree: Root, file: { value: unknown }) => Root

/** A picture that is still being written. Streamdown looks for it in all of the text, each time it is asked. */
const UNFINISHED = "streamdown:incomplete-image"

/** What Markdown makes of its own. Only what is written on one of these can lead anywhere, not the element itself. */
const PLAIN = new Set(
  "p ul ol li strong em del code pre blockquote h1 h2 h3 h4 h5 h6 table thead tbody tr th td br hr".split(" "),
)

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
