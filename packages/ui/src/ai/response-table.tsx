import { type ReactNode, useRef } from "react"
import { extractTableDataFromElement, tableDataToMarkdown } from "streamdown/core"

import { CopyButton } from "./copy-button"

/**
 * The table with its formulas as they are written, and with the links to its pictures. What draws a formula says it three
 * times: to see, to read out, and in TeX.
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
  return copy
}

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
