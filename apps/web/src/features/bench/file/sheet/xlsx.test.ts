import { expect, test } from "bun:test"
import { deflateRawSync } from "node:zlib"

import { openWorkbook } from "./xlsx"

/** A zip as Excel writes one: packed parts, and then the list of them. */
function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = []
  const list: Buffer[] = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(text)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(name.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(at, 42)
    list.push(entry, Buffer.from(name))
    parts.push(local, Buffer.from(name), data)
    at += 30 + name.length + data.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...parts, ...list, end]))
}

const book = (sheet: string) =>
  zip({
    "xl/workbook.xml": `<workbook><sheets><sheet name="Q&amp;A" sheetId="1" r:id="rId1"/><sheet name="Old" state="hidden" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>`,
    "xl/sharedStrings.xml": `<sst><si><t>Name</t></si><si><r><t>To</t></r><r><t>kyo</t></r><rPh><t>トウキョウ</t></rPh></si></sst>`,
    "xl/styles.xml": `<styleSheet><numFmts><numFmt numFmtId="164" formatCode="&quot;¥&quot;#,##0"/></numFmts><cellStyleXfs><xf numFmtId="9"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": sheet,
  })

const firstSheet = async (xml: string) => (await openWorkbook(book(xml))).sheets[0]!.read()

test("cells stand where they say, with their texts and formats, and hidden sheets are left out", async () => {
  const { sheets } = await openWorkbook(book("<worksheet/>"))
  expect(sheets.map(({ name }) => name)).toEqual(["Q&A"])
  const { rows, columns } = await firstSheet(
    `<x:worksheet><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="C1" t="s"><x:v>1</x:v></x:c></x:row>
     <x:row r="3"><x:c r="A3" s="1"><x:v>1200</x:v></x:c><x:c r="B3" s="2"/><x:c r="C3" s="2"><x:v>46381</x:v></x:c><x:c r="D3" t="inlineStr"><x:is><x:t>a &lt; b</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>`,
  )
  expect(columns).toBe(4)
  expect(rows.length).toBe(3)
  expect([rows[0]?.[0]?.text, rows[0]?.[2]?.text]).toEqual(["Name", "Tokyo"])
  expect(rows[1]).toBeUndefined()
  expect([0, 1, 2, 3].map((at) => rows[2]?.[at]?.text)).toEqual(["¥1,200", undefined, "2026-12-25", "a < b"])
})

test("a formula shows its result, or itself where the file has none", async () => {
  const { rows } = await firstSheet(
    `<worksheet><row r="1"><c r="A1"><f>SUM(B1:B2)</f><v>3</v></c><c r="B1"><f>1&lt;2</f><v></v></c></row></worksheet>`,
  )
  expect(rows[0]).toEqual([
    { text: "3", isNumber: true, formula: "=SUM(B1:B2)" },
    { text: "=1<2", formula: "=1<2" },
  ])
})

test("merged cells, frozen rows and what is beyond the last row", async () => {
  const { merges, frozen, cut, rows } = await firstSheet(
    `<worksheet><sheetViews><sheetView><pane ySplit="1" state="frozen"/></sheetView></sheetViews>
     <row r="1"><c r="A1"><v>1</v></c></row><row r="2"><c r="A2"><v>2</v></c></row><row r="20000"><c r="A20000"><v>3</v></c></row>
     <mergeCells><mergeCell ref="A1:C2"/></mergeCells></worksheet>`,
  )
  expect(merges).toEqual([{ row: 0, column: 0, rows: 2, columns: 3 }])
  expect({ frozen, cut, rows: rows.length }).toEqual({ frozen: 1, cut: true, rows: 2 })
})

test("a file with a password says so", async () => {
  await expect(openWorkbook(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0]))).rejects.toThrow("password")
})
