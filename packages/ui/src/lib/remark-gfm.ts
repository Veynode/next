import { gfmFromMarkdown } from "mdast-util-gfm"
import { gfm } from "micromark-extension-gfm"
import type { Processor } from "unified"

type Data = { micromarkExtensions?: unknown[]; fromMarkdownExtensions?: unknown[] }

/**
 * In place of the package of this name, which also brings what writes Markdown. Here it is only read.
 * @public See `alias` in the web app's vite.config.ts.
 */
export default function remarkGfm(this: Processor, options?: Parameters<typeof gfm>[0]) {
  const data = this.data() as Data
  ;(data.micromarkExtensions ??= []).push(gfm(options))
  ;(data.fromMarkdownExtensions ??= []).push(gfmFromMarkdown())
}
