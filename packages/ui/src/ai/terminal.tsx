import { useLayoutEffect, useRef } from "react"

import { Ansi } from "./ansi"
import { CopyButton } from "./copy-button"

export type TerminalProps = {
  /** The command that was run, drawn above its output. */
  command?: string | undefined
  /** What it printed; ANSI colours are drawn. */
  output: string
  /** It is still running: the end stays in view. */
  streaming?: boolean | undefined
}

/** AI Elements' Terminal, flat like our diffs: a command and what it printed, to read and to copy. */
export function Terminal({ command, output, streaming = false }: TerminalProps) {
  const screen = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (streaming && screen.current) screen.current.scrollTop = screen.current.scrollHeight
  }, [output, streaming])
  return (
    <div data-slot="terminal" className="group/terminal relative">
      <div ref={screen} data-slot="terminal-screen" tabIndex={0} role="group" aria-label="Terminal output">
        {command && (
          <pre data-slot="terminal-command">
            <span aria-hidden="true">$ </span>
            {command}
          </pre>
        )}
        {output && (
          <pre>
            <Ansi>{output.trimEnd()}</Ansi>
          </pre>
        )}
      </div>
      <CopyButton content={output || command || ""} />
    </div>
  )
}
