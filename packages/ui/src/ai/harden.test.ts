import type { Element, ElementContent, Root } from "hast"
import { expect, test } from "bun:test"
import { defaultRehypePlugins } from "streamdown/core"

import { fileLinks, harden, hrefOf } from "./harden"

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

/** What a link to this address has as its `href` in the end, and as its title. */
function drawn(href: string, words = "here"): (string | undefined)[] {
  const tree: Root = { type: "root", children: [el("p", {}, el("a", { href }, text(words)))] }
  fileLinks()(tree)
  const [plugin, schema] = defaultRehypePlugins.sanitize as unknown as [
    (schema: unknown) => (tree: Root) => Root,
    unknown,
  ]
  const [p] = harden()(plugin(schema)(tree), file).children as Element[]
  const { href: to, title } = (p!.children[0] as Element).properties
  return [to, (p!.children[0] as Element).tagName === "a" ? title : undefined] as (string | undefined)[]
}

test("a link to a file stays within the page, and says which file it is", () => {
  const files = {
    "src/a.ts": "#file=src/a.ts",
    "a.ts:12": "#file=a.ts:12",
    "a.ts%3A12-20": "#file=a.ts:12-20",
    "Makefile:3": "#file=Makefile:3",
    "../b.ts#L12": "#file=../b.ts#L12",
    "~/a%20b.ts": "#file=~/a%20b.ts",
    // From the root of the disk, also in a README, where `/a` is of the project.
    "file:///w/a.ts#L3": "#file=file:///w/a.ts#L3",
    "file://localhost/w/a.ts": "#file=file:///w/a.ts",
    "install.sh": "#file=install.sh",
    "notes.org": "#file=notes.org",
    "/w/说明.md": "#file=/w/%E8%AF%B4%E6%98%8E.md",
  }
  expect(Object.keys(files).map((href) => drawn(href)[0])).toEqual(Object.values(files))
  const titles = [drawn("~/a%20b.ts"), drawn("src/a.ts", "src/a.ts"), drawn("file:///w/a.ts")].map(([, to]) => to)
  expect(titles).toEqual(["~/a b.ts", undefined, "/w/a.ts"])
})

test("a site without its protocol gets one, and is no file", () => {
  const sites = ["www.example.com/docs", "example.com:8080/", "docs.example.dev/", "example.org/a.html"]
  expect(sites.map((href) => drawn(href)[0])).toEqual(sites.map((href) => `http://${href}`))
})

test("a picture that is written as a file's address is a link to it", () => {
  const tree: Root = { type: "root", children: [el("img", { src: "file:///w/a.png", alt: "Shot" })] }
  fileLinks()(tree)
  expect(tree.children).toEqual([el("a", { title: "/w/a.png", href: "#file=file:///w/a.png" }, text("Shot"))])
})

test("an address of thousands of dots takes no time", () => {
  const dots = ".".repeat(200_000)
  expect(hrefOf(dots)).toBe(`#file=${dots}`)
})

test("what is no file leads where it did, or nowhere", () => {
  const same = ["https://a.b/c.ts:12", "mailto:a@b.c", "tel:123", "#how-to"]
  expect(same.map((href) => drawn(href)[0])).toEqual(same)
  const none = [
    "javascript:alert(1)",
    "JavaScript:1",
    "java\tscript:alert(1)",
    " javascript:alert(1)",
    "data:text/html,a",
    "vscode://file/a.ts:3",
    "file://host/a.ts",
    "//a.b/c.ts",
  ]
  expect(none.map((href) => drawn(href)[0])).toEqual(none.map(() => undefined))
})
