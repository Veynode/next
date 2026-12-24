import {
  Button,
  CodeLine,
  type Coloured,
  languageOf,
  toast,
  Toggle,
  tokensOf,
  useCopy,
  useHighlightedSides,
} from "@veynode/ui"
import { MessageResponse } from "@veynode/ui/markdown"
import { heightSample, VirtualList, type VirtualListPosition } from "@veynode/virtual-list"
import { CheckIcon, CodeIcon, CopyIcon } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { Empty } from "../../../shell/Page"
import { followLinks } from "../follow-links"
import { type Pointed, usePointed } from "../pointed"
import { useOpenFile } from "../use-open-file"
import { FileBar, type FileProps } from "./FileBar"
import { Readable } from "./Readable"

/** It is drawn all at once: a longer one shows as it is written. */
const MOST_MARKDOWN = 200_000

type TextFileProps = FileProps & {
  text: string
  /** What is to be known of it before it is read. */
  note?: string | false | undefined
}

/** A text to read and to copy: code with its colours, Markdown as what it means. */
export function TextFile({ text, note, ...file }: TextFileProps) {
  const { session, path, isTab = false } = file
  const open = useOpenFile(session)
  const lines = usePointed(session.id, path)
  const pointed = isTab ? lines : undefined
  // Drawn as what it means, a text has no lines.
  const [source, setSource] = useState(pointed !== undefined)
  const [last, setLast] = useState(pointed)
  if (pointed !== last) {
    setLast(pointed)
    setSource(pointed !== undefined)
  }
  const isMarkdown = /\.(md|mdx|markdown)$/i.test(path) && text.length <= MOST_MARKDOWN
  const [copied, copy] = useCopy()
  const follow = followLinks((to) => {
    // `/docs` in a README is a folder of the project.
    const ofProject = !to.fromRoot && to.path.startsWith("/") && !to.path.startsWith(`${session.cwd}/`)
    open(ofProject ? { ...to, path: session.cwd + to.path } : to, path.slice(0, path.lastIndexOf("/")))
  })
  return (
    <>
      <FileBar {...file}>
        {isMarkdown && (
          <Toggle size="sm" aria-label="Source" title="Source" pressed={source} onPressedChange={setSource}>
            <CodeIcon />
          </Toggle>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={copied ? "Copied" : "Copy"}
          title="Copy"
          onClick={() => copy(text).catch(() => toast.error("Could not copy"))}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </FileBar>
      {note && <p className="flex-none bg-muted px-4 py-2 text-sm text-muted-foreground">{note}</p>}
      {text === "" ? (
        <Empty title="This file is empty" />
      ) : (
        <Readable session={session} path={path} text={text}>
          {isMarkdown && !source ? (
            <div className="mx-auto max-w-3xl px-4 py-2" {...follow}>
              <MessageResponse>{withFrontMatter(text)}</MessageResponse>
            </div>
          ) : (
            <Lines id={`${session.id}:${path}`} path={path} text={text} pointed={pointed} />
          )}
        </Readable>
      )}
    </>
  )
}

/** What stands between two rules at the start is data about the file, no heading. */
const withFrontMatter = (text: string) => text.replace(/^---\r?\n([\s\S]*?)\r?\n---\r?(?:\n|$)/, "```yaml\n$1\n```\n")

/** `coloured`: the whole file, which the colours of its line are in. */
type Line = { id: number; text: string; coloured: Coloured | undefined; pointed: boolean }

/** Where each file was left, for as long as this page is there. */
const left = new Map<string, VirtualListPosition>()
/** What a file was opened at already: after that it opens where it was left, as any other. */
const reached = new WeakSet<Pointed>()
/** In px: some lines before the one that is pointed at. So it is in the upper third, also on a phone on its side. */
const ABOVE = 80

const SAMPLE = "0".repeat(20)
const samples = {
  row: heightSample(<CodeLine no={1} text="0" />),
  text: {
    node: <CodeLine no={1} text={SAMPLE} />,
    read: (drawn: HTMLElement) => {
      const text = drawn.querySelector('[data-slot="code-text"]')!
      return {
        room: text.getBoundingClientRect().width,
        letter: text.firstElementChild!.getBoundingClientRect().width / SAMPLE.length,
      }
    },
  },
}

type LinesProps = { id: string; path: string; text: string; pointed: Pointed | undefined }

function Lines({ id, path, text, pointed }: LinesProps) {
  const now = useHighlightedSides(path, undefined, text)?.new
  // After a change the lines keep the colours they had, where they still are the same.
  const last = useRef<Coloured>(undefined)
  if (now) last.current = now
  const coloured = last.current
  const lines = useMemo(
    () =>
      text
        .replace(/\r?\n$/, "")
        .split(/\r?\n/)
        .map((line, i): Line => {
          const no = i + 1
          return { id: no, text: line, coloured, pointed: pointed ? no >= pointed.first && no <= pointed.last : false }
        }),
    [text, coloured, pointed],
  )
  useEffect(() => {
    if (pointed) reached.add(pointed)
  }, [pointed])
  // The file may have become shorter.
  const opensAt =
    pointed && !reached.has(pointed) ? { key: Math.min(pointed.first, lines.length), top: ABOVE } : left.get(id)
  // The colours come a moment later: until then it would flash without them. It does not wait long.
  const waits = !coloured && languageOf(path) !== undefined
  return (
    <div className={waits ? "animate-in delay-200 fill-mode-both fade-in" : undefined}>
      <VirtualList
        // One that is open already opens again, at the line.
        key={pointed?.press}
        items={lines}
        samples={samples}
        // Letters of other scripts are not all as wide as these, and where a line breaks only the browser knows.
        height={(line, _width, by) => {
          const long = line.text.replaceAll("\t", "    ")
          const isPlain = /^[ -~]*$/.test(long) && long.length * by.text.letter < by.text.room
          return isPlain ? by.row : undefined
        }}
        estimate={20}
        defaultPosition={opensAt}
        onPositionChange={(at) => (at ? left.set(id, at) : left.delete(id))}
      >
        {({ id, text, coloured, pointed }) => (
          <div className={pointed ? "bg-primary/10" : undefined}>
            <CodeLine no={id} text={text} tokens={coloured && tokensOf(coloured, id - 1)} />
          </div>
        )}
      </VirtualList>
    </div>
  )
}
