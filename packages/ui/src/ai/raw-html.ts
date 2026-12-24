import type { Element, Root, RootContent } from "hast"
import { find, html as names } from "property-information"
import { defaultRehypePlugins, registerRawHtmlPlugin } from "streamdown/core"

import { fileLinks, harden } from "./harden"

/** On an element of the Markdown's own tree in the HTML that is parsed: which one it is. */
const MARK = "data-veynode-node"

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")

/** Whether Markdown has HTML in it. Most has not. */
const hasRaw = (node: Root | RootContent): boolean =>
  (node.type as string) === "raw" || ("children" in node && node.children.some(hasRaw))

/** What `rehype-raw` does, with the browser's own HTML parser in place of parse5, a sixth of the app's first script. */
function rawHtml() {
  return (tree: Root): Root => {
    if (!hasRaw(tree)) return tree
    const own: Element[] = []
    const write = (node: Root | RootContent): string => {
      if (node.type === "root") return node.children.map(write).join("")
      if (node.type === "text") return escape(node.value)
      if (node.type === "element") {
        const { tagName, children } = node
        const open = `<${tagName} ${MARK}="${own.push(node) - 1}">`
        return VOID.has(tagName) ? open : `${open}${children.map(write).join("")}</${tagName}>`
      }
      return (node.type as string) === "raw" ? (node as unknown as { value: string }).value.replace(PLAIN, "") : ""
    }
    // A document of its own: nothing in it is loaded or run.
    const template = document.implementation.createHTMLDocument("").createElement("template")
    template.innerHTML = write(tree).replace(/<script\b[^>]*>(?![\s\S]*<\/script)/gi, "")
    return { type: "root", children: readAll(template.content, own) }
  }
}

/**
 * After one of these the browser reads everything as text, the Markdown's own tags too, until it is closed. Sanitizing
 * takes them away and keeps what is in them.
 */
const PLAIN = /<(title|textarea|style|iframe|xmp|noembed|noframes|plaintext)\b[^>]*>(?![\s\S]*<\/\1)/gi

/** What has nothing in it. In an SVG or MathML the browser lets it, but React draws nothing at all then: that goes after it. */
const VOID = new Set(["br", "hr", "img", "input", "source"])

const readAll = (parent: Node, own: readonly Element[]): RootContent[] =>
  [...parent.childNodes].flatMap((node): RootContent[] => {
    if (node.nodeType === Node.TEXT_NODE) return [{ type: "text", value: node.nodeValue ?? "" }]
    if (node.nodeType !== Node.ELEMENT_NODE) return []
    const el = node as globalThis.Element
    const children = readAll(el, own) as Element["children"]
    const mark = el.getAttribute(MARK)
    const from = mark === null ? undefined : own[Number(mark)]
    const element = {
      type: "element" as const,
      tagName: el.localName,
      properties: from?.properties ?? propertiesOf(el),
    }
    return VOID.has(el.localName) ? [{ ...element, children: [] }, ...children] : [{ ...element, children }]
  })

function propertiesOf(el: globalThis.Element): Element["properties"] {
  const properties: Element["properties"] = {}
  for (const { name, value } of el.attributes) {
    const { property, boolean, spaceSeparated } = find(names, name)
    properties[property] = boolean ? true : spaceSeparated ? value.split(/\s+/).filter(Boolean) : value
  }
  return properties
}

registerRawHtmlPlugin(rawHtml)

/** Streamdown's own, with HTML and links to files. */
export const rehypePlugins = [rawHtml, fileLinks, ...Object.values({ ...defaultRehypePlugins, harden })]
