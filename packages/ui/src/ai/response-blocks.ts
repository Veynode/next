import { cjk } from "@streamdown/cjk"
import type { Nodes, Root, RootContent } from "mdast"
import remarkParse from "remark-parse"
import { defaultRemarkPlugins, parseMarkdownIntoBlocks } from "streamdown/core"
import { unified } from "unified"

const markdown = unified()
  .use(remarkParse)
  .use([...cjk.remarkPluginsBefore, ...Object.values(defaultRemarkPlugins), ...cjk.remarkPluginsAfter])
  .freeze()

/** What a MessageResponse draws for this Markdown: the same blocks, with the same words in them. */
export const responseBlocks = (text: string): RootContent[] =>
  parseMarkdownIntoBlocks(text).flatMap((block) =>
    (markdown.runSync(markdown.parse(block)) as Root).children.map(drawn),
  )

function drawn<T extends Nodes>(node: T): T {
  // A picture is a link to it.
  if (node.type === "image") return { type: "text", value: node.alt || pictureName } as unknown as T
  // Streamdown leaves out the first line if it is empty, and all empty ones at the end.
  if (node.type === "code") return { ...node, value: node.value.replace(/^\n/, "").replace(/\n+$/, "") }
  return "children" in node ? { ...node, children: node.children.map(drawn) } : node
}

/** What a picture without a description is called. */
export const pictureName = "Picture"
