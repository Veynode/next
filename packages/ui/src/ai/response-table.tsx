import { type ReactNode, useRef } from "react"
import { extractTableDataFromElement, tableDataToMarkdown } from "streamdown/core"

import { CopyButton } from "./copy-button"

/** An answer's table, in one frame. A copy of it is a table in a document or a sheet, and Markdown in plain text. */
export function ResponseTable({ children }: { children?: ReactNode }) {
  const table = useRef<HTMLTableElement>(null)
  const content = () => {
    const element = table.current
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
