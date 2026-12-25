import { GhosttyCore } from "@wterm/ghostty"
import { expect, test } from "bun:test"

import { KeptRows } from "./kept-rows"

const ROWS = 8
const PATH = "~/code/a-long-name-of-a-folder/and-one-more"

async function terminal(cols: number, printed: string) {
  const core = await GhosttyCore.load({ wasmPath: import.meta.resolve("@wterm/ghostty/ghostty-vt.wasm") })
  core.init(cols, ROWS)
  core.writeString(printed)
  const rows = new KeptRows(core)
  return {
    /** Gets it, and hears what the shell answers. */
    resize(to: number, answer?: string) {
      rows.resize(() => core.resize(to, ROWS))
      if (answer !== undefined) this.print(answer)
    },
    print(text: string) {
      const bytes = new TextEncoder().encode(text)
      rows.makeRoom(bytes)
      core.writeRaw(bytes)
    },
    text() {
      const line = (row: number) =>
        Array.from({ length: core.getCols() }, (_, col) => String.fromCodePoint(core.getCell(row, col).char)).join("")
      return Array.from({ length: ROWS }, (_, row) => line(row).trimEnd())
        .join("\n")
        .trimEnd()
    },
    cursor() {
      const { row, col } = core.getCursor()
      return [row, col]
    },
  }
}

/** As zsh draws its prompt again: up to where it began, as it knows it, and all below is cleared. */
const again = (up: number, prompt: string) => `\r\r${"\x1b[A".repeat(up)}\x1b[0m\x1b[27m\x1b[24m\x1b[J${prompt}`

test("a prompt of several rows takes nothing with it that was printed before, however often the width changes", async () => {
  const prompt = `${PATH} $ `
  const one = await terminal(20, `one\r\ntwo\r\n${prompt}`)
  // 46 letters: three rows, then two, and one.
  one.resize(30, again(2, prompt))
  one.resize(40, again(1, prompt))
  one.resize(60, again(1, prompt))
  expect(one.text()).toBe(`one\ntwo\n${prompt.trimEnd()}`)
  expect(one.cursor()).toEqual([2, prompt.length])
  one.resize(30, again(0, prompt))
  one.resize(20, again(1, prompt))
  one.resize(60, again(2, prompt))
  expect(one.text()).toBe(`one\ntwo\n${prompt.trimEnd()}`)
})

test("neither does one with its folder in a line above, at the end of the screen, or that hears of two widths at once", async () => {
  const prompt = `${PATH}\r\n$ `
  const one = await terminal(20, `${"-\r\n".repeat(6)}one\r\ntwo\r\n${prompt}`)
  one.resize(30)
  one.resize(60, again(3, prompt))
  expect(one.text()).toEndWith(`-\none\ntwo\n${PATH}\n$`)
})

test("what does not go up again stays where it is, with the cursor after its blanks", async () => {
  const one = await terminal(20, `one\r\n${PATH}: `)
  one.resize(30, "yes")
  one.resize(60, "\r\n\x1b[Atwo")
  expect(one.text()).toBe(`one\ntwo${PATH.slice(3)}: yes`)
})
