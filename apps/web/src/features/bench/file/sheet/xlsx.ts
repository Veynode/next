import { builtIn, formatNumber } from "./number-format"
import { type Cell, type Merge, MOST_COLUMNS, MOST_FROZEN, MOST_ROWS, type Sheet } from "./sheet"
import { openZip } from "./zip"

/** A file of sheets. Each is read when it is looked at. */
export type Workbook = { sheets: { name: string; read: () => Promise<Sheet> }[] }

type Tag = { name: string; attributes: string; opens: boolean; closes: boolean; before: string }

/**
 * The tags of an XML text, each with the text before it. A sheet can have millions: it is read only as far as it is
 * shown, and never all of it is made into a tree.
 */
function* tagsOf(xml: string): Generator<Tag> {
  const found = /<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g
  let last = 0
  for (let match = found.exec(xml); match; match = found.exec(xml)) {
    const [all, end, name, attributes, alone] = match as unknown as [string, string, string, string, string]
    const before = xml.slice(last, match.index)
    last = match.index + all.length
    yield { name, attributes, opens: !end, closes: Boolean(end || alone), before }
  }
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }

const plain = (text: string) =>
  text
    .replaceAll(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex?: string, decimal?: string, name?: string) =>
      name ? (NAMED[name] ?? all) : String.fromCodePoint(hex ? Number.parseInt(hex, 16) : Number(decimal)),
    )
    .replaceAll("_x000D_", "")
    .replaceAll("\r\n", "\n")

function attribute({ attributes }: Tag, name: string): string | undefined {
  const found = new RegExp(`(?:^|[\\s:])${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes)
  const value = found?.[1] ?? found?.[2]
  return value === undefined ? undefined : plain(value)
}

const isOn = (value: string | undefined) => value === "1" || value === "true"

/** B3 is row 2 and column 1. */
function placeOf(name: string): { row: number; column: number } {
  const [, letters = "", row = ""] = /^\$?([A-Z]+)\$?(\d+)$/i.exec(name) ?? []
  let column = 0
  for (const letter of letters.toUpperCase()) column = column * 26 + letter.charCodeAt(0) - 64
  return { row: Number(row) - 1, column: column - 1 }
}

/** The texts that the cells of all sheets point at. How a word is to be spoken, in Japanese, is left out. */
function stringsOf(xml: string): string[] {
  const strings: string[] = []
  let text = ""
  let spoken = false
  for (const tag of tagsOf(xml)) {
    if (tag.name === "rPh") spoken = tag.opens && !tag.closes
    else if (tag.name === "t" && !tag.opens && !spoken) text += plain(tag.before)
    else if (tag.name === "si" && tag.closes) {
      strings.push(text)
      text = ""
    }
  }
  return strings
}

/** The number format of each style that a cell can have. */
function formatsOf(xml: string): (string | undefined)[] {
  const own = new Map<number, string>()
  const formats: (string | undefined)[] = []
  let within = false
  for (const tag of tagsOf(xml)) {
    if (tag.name === "numFmt" && tag.opens) own.set(Number(attribute(tag, "numFmtId")), attribute(tag, "formatCode")!)
    else if (tag.name === "cellXfs") within = tag.opens
    else if (tag.name === "xf" && tag.opens && within) {
      const id = Number(attribute(tag, "numFmtId") ?? 0)
      formats.push(own.get(id) ?? builtIn(id))
    }
  }
  return formats
}

type Known = { strings: string[]; formats: (string | undefined)[]; from1904: boolean }

function readSheet(xml: string, { strings, formats, from1904 }: Known): Sheet {
  const rows: (Cell | undefined)[][] = []
  const widths: number[] = []
  const merges: Merge[] = []
  let [columns, frozen, row, column] = [0, 0, -1, -1]
  let cut = false
  let [type, style, value, formula, spoken] = ["", 0, "", "", false]

  const cell = (): Cell | undefined => {
    const worked = formula && { formula: `=${formula}` }
    // A program that writes files without working them out leaves the formula alone there.
    if (value === "") return worked ? { text: worked.formula, ...worked } : undefined
    if (type === "s") return { text: strings[Number(value)] ?? "", ...worked }
    if (type === "b") return { text: value === "1" ? "TRUE" : "FALSE", ...worked }
    if (type === "" || type === "n")
      return { text: formatNumber(Number(value), formats[style], from1904), isNumber: true, ...worked }
    // The date of a cell that has it in words, without a time that says nothing.
    if (type === "d") return { text: value.replace("T", " ").replace(/ 00:00:00(\.0+)?Z?$/, ""), ...worked }
    return { text: value, ...worked }
  }

  for (const tag of tagsOf(xml)) {
    const { name, opens, closes, before } = tag
    if (name === "pane" && opens) {
      // Rows that are only split, not frozen, are counted in another measure.
      if (attribute(tag, "state")?.startsWith("frozen")) frozen = Number(attribute(tag, "ySplit") ?? 0)
    } else if (name === "col" && opens) {
      const width = Number(attribute(tag, "width"))
      const last = Math.min(Number(attribute(tag, "max")), MOST_COLUMNS)
      if (width > 0) for (let at = Number(attribute(tag, "min")) - 1; at < last; at++) widths[at] = width
    } else if (name === "row" && opens) {
      row = Number(attribute(tag, "r") ?? row + 2) - 1
      column = -1
    } else if (name === "c") {
      if (opens) {
        const at = attribute(tag, "r")
        column = at ? placeOf(at).column : column + 1
        type = attribute(tag, "t") ?? ""
        style = Number(attribute(tag, "s") ?? 0)
        value = formula = ""
      }
      if (!closes) continue
      const done = cell()
      if (!done) continue
      if (row >= MOST_ROWS || column >= MOST_COLUMNS) {
        cut = true
        continue
      }
      ;(rows[row] ??= [])[column] = done
      columns = Math.max(columns, column + 1)
    } else if (name === "rPh") spoken = opens && !closes
    else if (!opens && (name === "v" || (name === "t" && !spoken))) value += plain(before)
    else if (!opens && name === "f") formula = plain(before)
    else if (name === "mergeCell" && opens) {
      const [from, to] = attribute(tag, "ref")!.split(":").map(placeOf)
      if (!from || !to || from.row >= rows.length || from.column >= columns) continue
      const [last, end] = [Math.min(to.row, rows.length - 1), Math.min(to.column, MOST_COLUMNS - 1)]
      columns = Math.max(columns, end + 1)
      merges.push({ ...from, rows: last - from.row + 1, columns: end - from.column + 1 })
    }
  }
  return { rows, columns, widths, merges, frozen: Math.min(frozen, MOST_FROZEN, rows.length), cut }
}

/** What an Office file with a password begins with: it is no zip. So does one of before 2007. */
const LOCKED = [0xd0, 0xcf, 0x11, 0xe0]

export async function openWorkbook(bytes: Uint8Array<ArrayBuffer>): Promise<Workbook> {
  if (LOCKED.every((byte, at) => bytes[at] === byte)) throw new Error("This spreadsheet has a password or is too old")
  const read = openZip(bytes)
  const about = await read("xl/workbook.xml")
  if (about === undefined) throw new Error("This is not a spreadsheet")
  const files = new Map<string, string>()
  for (const tag of tagsOf((await read("xl/_rels/workbook.xml.rels")) ?? ""))
    if (tag.name === "Relationship" && tag.opens) {
      const target = attribute(tag, "Target") ?? ""
      files.set(attribute(tag, "Id") ?? "", target.startsWith("/") ? target.slice(1) : `xl/${target}`)
    }
  let from1904 = false
  const named: { name: string; file: string }[] = []
  for (const tag of tagsOf(about)) {
    if (tag.name === "workbookPr" && tag.opens) from1904 = isOn(attribute(tag, "date1904"))
    if (tag.name !== "sheet" || !tag.opens) continue
    const file = files.get(attribute(tag, "id") ?? "")
    // One that is hidden, or has only a chart, is left out.
    if (!file || !file.includes("worksheets/") || attribute(tag, "state")?.toLowerCase().includes("hidden")) continue
    named.push({ name: attribute(tag, "name") ?? "", file })
  }
  if (named.length === 0) throw new Error("There is no sheet in this file")
  let known: Promise<Known> | undefined
  const know = async (): Promise<Known> => ({
    strings: stringsOf((await read("xl/sharedStrings.xml")) ?? ""),
    formats: formatsOf((await read("xl/styles.xml")) ?? ""),
    from1904,
  })
  return {
    sheets: named.map(({ name, file }) => ({
      name,
      read: async () => {
        const [xml, shared] = await Promise.all([read(file), (known ??= know())])
        return readSheet(xml ?? "", shared)
      },
    })),
  }
}
