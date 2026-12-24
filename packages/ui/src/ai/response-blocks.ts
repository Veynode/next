import { cjk } from "@streamdown/cjk"
import type { Nodes, Root, RootContent } from "mdast"
import remarkParse from "remark-parse"
import { defaultRemarkPlugins, parseMarkdownIntoBlocks } from "streamdown/core"
import { unified } from "unified"

import { strikeDone } from "./done-tasks"
import { withFormulas } from "./formulas"
import { linkPaths } from "./paths"
import { isNumber } from "./whole-numbers"

/** What is done with the tree of the Markdown, and in an answer with `paths`. */
export const remarkPlugins = [...Object.values(defaultRemarkPlugins), strikeDone]
export const remarkPluginsWithPaths = [...remarkPlugins, linkPaths]

const parserOf = (plugins: typeof remarkPlugins) =>
  unified()
    .use(remarkParse)
    .use([...cjk.remarkPluginsBefore, ...plugins, ...cjk.remarkPluginsAfter])
    .freeze()
const markdown = parserOf(remarkPlugins)
const markdownWithPaths = parserOf(remarkPluginsWithPaths)

/** Only drawing them tells how high formulas are, and they may not be drawn yet. */
type Formula = { type: "math"; value: string }
type Block = RootContent | Formula

/**
 * What a MessageResponse draws for this Markdown: the same blocks, with the same words in them. A picture is a link or is
 * drawn (see `DrawLinked`), so how high that is only drawing it tells, too.
 */
export const responseBlocks = (text: string): Block[] => blocksOf(text, markdown)

/** The same for one with `paths`. */
export const responseBlocksWithPaths = (text: string): Block[] => blocksOf(text, markdownWithPaths)

const blocksOf = (text: string, parser: typeof markdown): Block[] =>
  withFormulas(text).some
    ? [{ type: "math", value: text }]
    : parseMarkdownIntoBlocks(text).flatMap((block) =>
        (parser.runSync(parser.parse(block)) as Root).children.map(drawn),
      )

function drawn<T extends Nodes>(node: T): T {
  // Streamdown leaves out the empty lines at the end.
  if (node.type === "code") return { ...node, value: node.value.replace(/\n+$/, "") }
  if (!("children" in node)) return node
  const own = { ...node, children: node.children.map(drawn) }
  return node.type === "tableCell" ? { ...own, whole: isNumber(node) } : own
}

/** What a picture without a description is called. */
export const pictureName = "Picture"
