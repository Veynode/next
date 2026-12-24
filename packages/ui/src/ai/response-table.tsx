import { type ComponentProps, type ReactNode, useRef } from "react"
import { type ExtraProps, extractTableDataFromElement, tableDataToMarkdown } from "streamdown/core"

import { CopyButton } from "./copy-button"
import { FILE } from "./harden"
import { isNumber } from "./whole-numbers"

/**
 * The table with its formulas as they are written, and with the links to its pictures and files. What draws a formula says
 * it three times: to see, to read out, and in TeX.
 */
function written(table: HTMLTableElement): HTMLTableElement {
  const copy = table.cloneNode(true) as HTMLTableElement
  for (const formula of copy.querySelectorAll(".katex"))
    formula.replaceWith(`$${formula.querySelector("annotation")?.textContent ?? ""}$`)
  for (const picture of copy.querySelectorAll<HTMLElement>("[data-slot=response-picture]")) {
    const link = document.createElement("a")
    link.setAttribute("href", picture.dataset.address ?? "")
    link.textContent = picture.dataset.name ?? ""
    picture.replaceWith(link)
  }
  for (const link of copy.querySelectorAll<HTMLAnchorElement>(`a[href^="${FILE}"]`)) {
    // One that leads where it says is a path, and with a title it says something else (see harden.ts).
    const path = document.createElement("code")
    path.textContent = link.textContent
    if (link.title) link.setAttribute("href", link.getAttribute("href")!.slice(FILE.length))
    else link.replaceWith(path)
    link.removeAttribute("title")
  }
  for (const words of copy.querySelectorAll("[data-slot=response-cell]")) words.replaceWith(...words.childNodes)
  return copy
}

/** `node`: as it was before it was drawn. */
type CellProps<Name extends "th" | "td"> = ComponentProps<Name> & ExtraProps

/**
 * What is in a cell has a box of its own, which can be told how wide to get at most: a column as wide as what is in it
 * keeps numbers and names whole.
 */
const Words = ({ node, children }: Pick<CellProps<"td">, "node" | "children">) => (
  <div data-slot="response-cell" data-number={(node && isNumber(node)) || undefined}>
    {children}
  </div>
)
export const ResponseHead = ({ style, colSpan, rowSpan, ...words }: CellProps<"th">) => (
  <th style={style} colSpan={colSpan} rowSpan={rowSpan}>
    <Words {...words} />
  </th>
)
export const ResponseCell = ({ style, colSpan, rowSpan, ...words }: CellProps<"td">) => (
  <td style={style} colSpan={colSpan} rowSpan={rowSpan}>
    <Words {...words} />
  </td>
)

/** An answer's table, in one frame. A copy of it is a table in a document or a sheet, and Markdown in plain text. */
export function ResponseTable({ children }: { children?: ReactNode }) {
  const table = useRef<HTMLTableElement>(null)
  const content = () => {
    const element = table.current && written(table.current)
    const markdown = element ? tableDataToMarkdown(extractTableDataFromElement(element)) : ""
    return new ClipboardItem({
      "text/plain": new Blob([markdown], { type: "text/plain" }),
      "text/html": new Blob([element?.outerHTML ?? ""], { type: "text/html" }),
    })
  }
  return (
    <div data-slot="response-table">
      <div data-slot="response-table-scroll">
        <table ref={table}>{children}</table>
      </div>
      <CopyButton content={content} />
    </div>
  )
}
