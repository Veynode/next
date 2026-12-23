import "katex/dist/katex.min.css"

import { createMathPlugin } from "@streamdown/math"
import type { Element, Root, RootContent } from "hast"
import type { MathPlugin } from "streamdown/core"
import type { Plugin, Processor, Transformer } from "unified"

import { DISPLAYED } from "./formulas"

const katex = createMathPlugin({ errorColor: "var(--muted-foreground)" })
const [typeset, options] = katex.rehypePlugin as [Plugin<[object], Root>, object]

/** Nothing in a formula is larger than so many ems. What only LaTeX minds, such as Chinese in it, is no matter here. */
const LIMITS = { maxSize: 40, strict: false }

/** Draws what `withFormulas` has written. A formula KaTeX cannot read is its text. */
function rehypeFormulas(this: Processor) {
  const draw = typeset.call(this, { ...options, ...LIMITS })!
  return (tree: Root, file: Parameters<Transformer>[1]) => {
    each(tree, (code) => {
      const [text] = code.children
      if (code.tagName !== "code" || text?.type !== "text" || !text.value.startsWith(DISPLAYED)) return
      text.value = text.value.slice(DISPLAYED.length)
      code.properties.className = ["language-math", "math-display"]
    })
    void draw(tree, file, () => {})
    each(tree, ({ properties }) => {
      if (Array.isArray(properties.className) && properties.className.includes("katex-error")) delete properties.title
    })
  }
}

function each(node: Root | RootContent, see: (element: Element) => void): void {
  if (node.type === "element") see(node)
  if ("children" in node) node.children.forEach((child) => each(child, see))
}

/** The plugin Streamdown has for formulas, with KaTeX, which is large. See `use-math.ts`. */
export const math: MathPlugin = { ...katex, rehypePlugin: rehypeFormulas }
