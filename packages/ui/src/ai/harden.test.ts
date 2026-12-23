import type { Element, ElementContent, Root } from "hast"
import { expect, test } from "bun:test"
import { defaultRehypePlugins } from "streamdown/core"

import { harden } from "./harden"

const text = (value: string): ElementContent => ({ type: "text", value })
const el = (tagName: string, properties: Element["properties"], ...children: ElementContent[]): Element => ({
  type: "element",
  tagName,
  properties,
  children,
})
const file = { value: "" }
const ours = (node: ElementContent): Root => harden()({ type: "root", children: [node] }, file)
const whole = (node: ElementContent): Root => {
  const [plugin, options] = defaultRehypePlugins.harden as unknown as [
    (options: unknown) => ReturnType<typeof harden>,
    unknown,
  ]
  const check = plugin(options)
  return check({ type: "root", children: [node] }, file)
}

test("a link that runs something is none, however deep it is in what has nothing to check", () => {
  const list = (href: string) => el("ul", {}, el("li", {}, el("strong", {}, el("a", { href }, text("here")))))
  expect(JSON.stringify(ours(list("https://a.b/c")))).toContain('"href":"https://a.b/c"')
  expect(JSON.stringify(ours(list("javascript:alert(1)")))).not.toContain('"href"')
})

test("checking only what has something to check gives what checking all gives", () => {
  const url = "javascript:alert(1)"
  const trees: ElementContent[] = [
    el("table", {}, el("tr", {}, el("td", { align: "right", background: url }, el("a", { href: "/x" }, text("a"))))),
    el("p", { onClick: "x()", style: `background:url(${url})` }, el("img", { src: url, alt: "b" }), text("c")),
    el("ol", { start: 3, formAction: url }, el("li", {}, el("a", {}, text("d")), el("code", { className: ["e"] }))),
    el(
      "blockquote",
      { cite: url },
      { type: "comment", value: "f" },
      el("p", {}, { type: "raw", value: "<g>" } as never),
    ),
    el("div", { title: url }, el("p", {}, el("a", { href: "https://a.b", target: "_top" }, text("h")))),
    el("script", {}, text("i")),
  ]
  for (const tree of trees) expect(ours(structuredClone(tree))).toEqual(whole(structuredClone(tree)))
})
