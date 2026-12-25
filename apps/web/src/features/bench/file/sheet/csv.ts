import { type Cell, MOST_COLUMNS, MOST_ROWS, type Sheet } from "./sheet"

const NUMBER = /^[-+]?[\d.,]*\d%?$/

/** What stands between the cells: what is most often in the first line, outside of quotes. */
function delimiterOf(text: string): string {
  const counts = new Map([",", ";", "\t", "|"].map((one) => [one, 0]))
  let quoted = false
  for (const letter of text) {
    if (letter === '"') quoted = !quoted
    else if (!quoted && letter === "\n") break
    else if (!quoted && counts.has(letter)) counts.set(letter, counts.get(letter)! + 1)
  }
  return [...counts].reduce((most, one) => (one[1] > most[1] ? one : most))[0]
}

/** The table in a CSV or TSV file. Its first row is taken for its headings. */
export function readCsv(text: string, delimiter = delimiterOf(text)): Sheet {
  const rows: Cell[][] = []
  let row: Cell[] = []
  let columns = 0
  let cut = false
  let at = 0
  const add = (value: string) => {
    if (row.length < MOST_COLUMNS) row.push(NUMBER.test(value) ? { text: value, isNumber: true } : { text: value })
    else cut = true
  }
  while (at < text.length) {
    if (rows.length === MOST_ROWS) {
      cut = true
      break
    }
    let value = ""
    if (text[at] === '"') {
      at++
      for (;;) {
        const end = text.indexOf('"', at)
        // The file may end within quotes, as one does of which only the beginning is here.
        value += text.slice(at, end < 0 ? text.length : end)
        at = end < 0 ? text.length : end + 1
        if (end < 0 || text[at] !== '"') break
        value += '"'
        at++
      }
    }
    const from = at
    while (at < text.length && text[at] !== delimiter && text[at] !== "\n" && text[at] !== "\r") at++
    add(value + text.slice(from, at))
    if (text[at] === delimiter) {
      at++
      // With nothing after it there is still an empty cell.
      if (at < text.length) continue
      add("")
    } else if (text[at] === "\r" && text[at + 1] === "\n") at += 2
    else at++
    rows.push(row)
    columns = Math.max(columns, row.length)
    row = []
  }
  return { rows, columns, widths: [], merges: [], frozen: rows.length > 1 ? 1 : 0, cut }
}
