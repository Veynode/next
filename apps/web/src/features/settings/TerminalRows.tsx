import { useMutation } from "@tanstack/react-query"
import { TERMINAL_THEMES, type TerminalConfig } from "@veynode/protocol"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@veynode/ui"
import { ALargeSmallIcon, FileCogIcon, SquareTerminalIcon, TypeIcon } from "lucide-react"
import { useState } from "react"

import { useNode } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { Row, Rows } from "./Rows"

const SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20, 24]
/** The one that comes with Veynode, and those people have. */
const FONTS = [
  "JetBrains Mono",
  "Cascadia Code",
  "Consolas",
  "Courier New",
  "DejaVu Sans Mono",
  "Fira Code",
  "Hack",
  "IBM Plex Mono",
  "Iosevka",
  "Menlo",
  "MesloLGS NF",
  "Monaco",
  "SF Mono",
  "Source Code Pro",
  "Ubuntu Mono",
]

/** A page cannot ask which fonts there are. But one that is not there leaves the letters as they were. */
function fontsHere(): string[] {
  const context = document.createElement("canvas").getContext("2d")!
  const widthIn = (font: string) => {
    context.font = `40px ${font}`
    return context.measureText("mmmiiiWWW").width
  }
  const without = widthIn("serif")
  return FONTS.filter((name, i) => i === 0 || widthIn(`"${name}", serif`) !== without)
}

/** How terminals look, on every device: it is in this computer's `config.json`, which one can also write in. */
export function TerminalRows() {
  const { terminal, problem } = useNode().config
  const [fonts] = useState(fontsHere)
  const { theme, fontFamily, fontSize } = terminal
  const { mutate } = useMutation(nodeMutation("config/set"))
  const set = (change: Partial<TerminalConfig>) => mutate({ terminal: change })
  return (
    <Rows>
      <Row icon={<SquareTerminalIcon className="size-5" />} name="Terminal theme">
        <Choice label="Terminal theme" value={theme} options={TERMINAL_THEMES} onChoose={(theme) => set({ theme })} />
      </Row>
      <Row icon={<TypeIcon className="size-5" />} name="Terminal font">
        <Choice
          label="Terminal font"
          value={fontFamily}
          options={fonts}
          onChoose={(fontFamily) => set({ fontFamily })}
        />
      </Row>
      <Row icon={<ALargeSmallIcon className="size-5" />} name="Terminal text size">
        <Choice
          label="Terminal text size"
          value={fontSize}
          options={SIZES}
          onChoose={(fontSize) => set({ fontSize })}
        />
      </Row>
      {problem && (
        <Row icon={<FileCogIcon className="size-5" />} name="config.json" problem="Has a mistake" reason={problem} />
      )}
    </Rows>
  )
}

/** One of these. The file may say another, which is then one of them. */
function Choice<T extends string | number>(props: {
  label: string
  value: T
  options: readonly T[]
  onChoose: (value: T) => void
}) {
  const { label, value, options, onChoose } = props
  return (
    <Select value={value} onValueChange={(next) => next !== null && onChoose(next)}>
      <SelectTrigger aria-label={label} className="max-w-44">
        <SelectValue>{(value: T) => <span className="truncate">{value}</span>}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end" className="w-auto max-w-(--available-width) min-w-(--anchor-width)">
        {[...new Set([...options, value])].map((option) => (
          <SelectItem key={option} value={option}>
            <span className="truncate">{option}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
