import type { TerminalConfig } from "@veynode/protocol"
import type { CSSProperties } from "react"

/** What makes an element look as the person's terminals: its colours, which terminal-themes.css of @veynode/ui has, and its letters. */
export function terminalLook({ theme, fontFamily, fontSize }: TerminalConfig) {
  // Each name in quotes, as it may have a space or begin with a digit. The last ones are there on every device.
  const fonts = fontFamily.split(",").map((name) => `"${name.replace(/["\\]/g, "").trim()}"`)
  return {
    "data-terminal-theme": theme,
    style: {
      "--term-font-family": [...fonts, '"Terminal Symbols"', "var(--font-mono)"].join(", "),
      "--term-font-size": `${fontSize}px`,
      "--term-row-height": `${Math.round(fontSize * 1.4)}px`,
    } as CSSProperties,
  }
}
