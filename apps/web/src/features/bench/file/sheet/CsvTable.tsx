import { useMemo } from "react"

import { readCsv } from "./csv"
import { SheetTable } from "./SheetTable"

export default function CsvTable({ path, text }: { path: string; text: string }) {
  const sheet = useMemo(() => readCsv(text, /\.tsv$/i.test(path) ? "\t" : undefined), [path, text])
  return <SheetTable sheet={sheet} />
}
