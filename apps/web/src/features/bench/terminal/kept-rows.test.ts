import { GhosttyCore } from "@wterm/ghostty"
import { expect, test } from "bun:test"

import { KeptRows } from "./kept-rows"

const ROWS = 8
const PATH = "~/code/a-long-name-of-a-folder/and-one-more"

async function terminal(cols: number, printed: string, keeps = true) {
  const core = await GhosttyCore.load({ wasmPath: import.meta.resolve("@wterm/ghostty/ghostty-vt.wasm") })
  core.init(cols, ROWS)
  core.writeString(printed)
  const rows = new KeptRows(core)
  return {
    /** Gets it, and hears what the shell answers. */
    resize(to: number, answer?: string) {
      if (keeps) rows.willResize()
      core.resize(to, ROWS)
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

test("nor does one that is cleared from its end, with the cursor in the middle of what is typed", async () => {
  const typed = `${PATH} $ echo ${"x".repeat(25)}`
  const one = await terminal(40, `one\r\ntwo\r\n${typed}\x1b[A`)
  // 76 letters in two rows. bash goes down to the last one, and clears its way up.
  one.resize(80, `\r\r\n\r\x1b[K\r\x1b[A\x1b[K\r${typed}`)
  expect(one.text()).toBe(`one\ntwo\n${typed}`)
})

test("what a program prints that does not draw again comes out as without it", async () => {
  const printed = async (keeps: boolean) => {
    // A row that is just full, a sequence in two parts, and a step up that ends inside a line.
    const one = await terminal(20, "12345678901234567890", keeps)
    one.resize(30, "1\x1b[3")
    one.resize(20, "1mtwo")
    one.resize(30, "\x1b[A\r")
    return [one.text(), one.cursor()]
  }
  expect(await printed(true)).toEqual(await printed(false))
})

test("a program that goes up by the rows its text has in the new width takes nothing with it either", async () => {
  const text = `? ${PATH}\r\n  first\r\n  second`
  const one = await terminal(60, `one\r\ntwo\r\n${text}`)
  // 45 letters: one row, then two. It clears each row on its way.
  one.resize(30, `${"\x1b[2K\x1b[A".repeat(3)}\x1b[2K\x1b[G${text}`)
  one.resize(60)
  expect(one.text()).toBe(`one\ntwo\n${text.replaceAll("\r", "")}`)
})

test("one that goes up and on in the same column finds it", async () => {
  const one = await terminal(20, "one ....\r\ntwo ....")
  one.resize(30, "\x1b[A\x1b[4Ddone")
  expect(one.text()).toBe("one done\ntwo ....")
})
