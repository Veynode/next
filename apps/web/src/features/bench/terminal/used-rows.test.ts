import { expect, test } from "bun:test"

import { usedRows } from "./used-rows"

/** A row is a text, where `#` is a cell that has only a colour. */
function usedOf(rows: string[], cursor: number): number {
  return usedRows({
    getRows: () => rows.length,
    getCols: () => 4,
    getCursor: () => ({ row: cursor, col: 0, visible: true }),
    getCell: (row, col) => {
      const char = rows[row]!.charAt(col) || " "
      return { char: char === "#" ? 32 : char.charCodeAt(0), fg: 256, bg: char === "#" ? 4 : 256, flags: 0 }
    },
  })
}

test("the rows end with the last one that shows something, or with the cursor", () => {
  expect(usedOf(["ls", "a", "", "", ""], 2)).toBe(3)
  expect(usedOf(["ls", "", "a", "", ""], 0)).toBe(3)
  expect(usedOf(["ls", "", "", "  #", ""], 0)).toBe(4)
  expect(usedOf(["a", "a", "a"], 0)).toBe(3)
  expect(usedOf(["", "", ""], 0)).toBe(1)
})
