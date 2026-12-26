import {
  fileSticker,
  Button,
  CodeLine,
  type Coloured,
  isMarkdown as isProse,
  languageOf,
  Tabs,
  TabsList,
  TabsTrigger,
  Toggle,
  tokensOf,
  useCopy,
  useHighlightedSides,
} from "@veynode/ui"
import { MessageResponse } from "@veynode/ui/markdown"
import { useMode, usePage } from "@veynode/navigation/react"
import { heightSample, VirtualList, type VirtualListHandle, type VirtualListPosition } from "@veynode/virtual-list"
import { CheckIcon, CodeIcon, CopyIcon, EyeIcon, PencilIcon, SearchIcon } from "lucide-react"
import { lazy, type RefObject, Suspense, useEffect, useMemo, useRef, useState } from "react"

import { useFinder } from "../../../shell/finders"
import { Empty } from "../../../shell/Page"
import { followLinks } from "../follow-links"
import { type Pointed, usePointed } from "../pointed"
import { useOpenFile } from "../use-open-file"
import { Changes } from "./Changes"
import { EditFile } from "./EditFile"
import { FileBar, type FileProps } from "./FileBar"
import { FilePicture } from "./FilePicture"
import { FindInFile } from "./FindInFile"
import { linesOf } from "./places"
import { Readable } from "./Readable"
import { isSvg, svgSrc } from "./svg"
import type { Editing, Since } from "./use-editing"

const CsvTable = lazy(() => import("./sheet/CsvTable"))

/** It is drawn all at once: a longer one shows as it is written. */
const MOST_MARKDOWN = 200_000

type TextFileProps = FileProps & {
  text: string
  /** What is to be known of it before it is read. */
  note?: string | false | undefined
  /** It can be written in. `text` is with what was. */
  editing?: Editing | undefined
}

const SINCE: Record<Since, string> = {
  changed: "Someone else changed this file too",
  gone: "This file is gone. Save it to have it back",
  other: "This file cannot be changed here any more",
}

/** A text to read, to copy and to write in: code with its colours, Markdown as what it means, CSV as a table, SVG as its picture. */
export function TextFile({ text, note, editing, ...file }: TextFileProps) {
  const { session, path, isTab = false } = file
  const open = useOpenFile(session)
  const lines = usePointed(session.id, path)
  const pointed = isTab ? lines : undefined
  const [last, setLast] = useState(pointed)
  const [writes, setWrites] = useState(editing?.draft !== undefined && !pointed)
  // Drawn as what it means, a text has no lines.
  const [source, setSource] = useState(pointed !== undefined || writes)
  const isWritten = writes && editing !== undefined
  const compares = editing?.compares === true
  const isDirty = editing?.draft !== undefined
  const field = useRef<HTMLTextAreaElement>(null)
  const id = `${session.id}:${path}`
  if (pointed !== last) {
    setLast(pointed)
    setSource(pointed !== undefined || writes)
    // A link leads to these lines.
    if (pointed) setWrites(false)
  }
  const isMarkdown = isProse(path) && text.length <= MOST_MARKDOWN
  const isTable = /\.(csv|tsv)$/i.test(path)
  const isPicture = isSvg(path)
  const hasPreview = isMarkdown || isTable || isPicture
  const showsLines = !hasPreview || source
  /** The field is seen. It is still there behind the preview, with its caret and what can be undone. */
  const isEdited = isWritten && showsLines
  const [copied, copy] = useCopy()
  const { active } = usePage()
  const phone = useMode() === "stack"
  const tab = useRef<Element>(null)
  const area = useRef<HTMLDivElement>(null)
  const list = useRef<VirtualListHandle>(null)
  const written = { area: useRef<HTMLDivElement>(null), list: useRef<VirtualListHandle>(null) }
  /** How often it was asked for. Undefined: it is closed. */
  const [finds, setFinds] = useState<number>()
  const find = () => {
    // What is looked for is marked in the lines: a table and a picture have none.
    if (isTable || isPicture) setSource(true)
    setFinds((count = 0) => count + 1)
  }
  const show = (as: string) => {
    setSource(as === "source")
    // It goes on where the caret was. On a phone the keyboard would come up.
    if (as === "source" && isWritten && !phone)
      requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
  }
  useFinder(tab, active && text !== "" && !compares, phone, find)
  const follow = followLinks((to) => {
    // `/docs` in a README is a folder of the project.
    const ofProject = !to.fromRoot && to.path.startsWith("/") && !to.path.startsWith(`${session.cwd}/`)
    open(ofProject ? { ...to, path: session.cwd + to.path } : to, path.slice(0, path.lastIndexOf("/")))
  })
  return (
    <div
      // Also with the focus in what is beside the file, such as the tree of files.
      ref={(box) => {
        tab.current = box?.closest("[data-pane]") ?? box
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <FileBar
        {...file}
        end={undefined}
        mark={
          editing?.draft && (
            <button
              type="button"
              aria-label="Not saved. Show changes"
              title="Not saved"
              aria-pressed={compares}
              className="ml-0.5 grid size-7 flex-none place-items-center rounded-md hover:bg-muted"
              onClick={() => editing.setCompares(!compares)}
            >
              <span className="size-2 rounded-full bg-primary" />
            </button>
          )
        }
      >
        {hasPreview && !compares && (
          <Tabs value={source ? "source" : "preview"} onValueChange={show}>
            <TabsList data-size="sm" aria-label="Show as">
              <TabsTrigger value="preview" aria-label="Preview" title="Preview" className="px-2">
                <EyeIcon />
              </TabsTrigger>
              <TabsTrigger value="source" aria-label="Source" title="Source" className="px-2">
                <CodeIcon />
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
        {text !== "" && !compares && (
          <Button variant="ghost" size="icon-sm" aria-label="Find in file" title="Find in file" onClick={find}>
            <SearchIcon />
          </Button>
        )}
        {/* On a phone the name of the file needs its room. */}
        {!compares && !(phone && hasPreview) && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={copied ? "Copied" : "Copy"}
            title="Copy"
            onClick={() => void copy(text)}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </Button>
        )}
        {editing && !compares && (
          <Toggle
            size="sm"
            aria-label="Edit file"
            title="Edit file"
            pressed={isEdited}
            onPressedChange={(writes) => {
              setWrites(writes)
              setSource(true)
            }}
          >
            <PencilIcon />
          </Toggle>
        )}
        {!compares && (
          // One takes the place of the other, so that nothing beside them moves.
          <div
            className={`grid flex-none items-center justify-items-end *:[grid-area:1/1] ${editing ? "min-w-14.5" : ""}`}
          >
            <div className={`flex items-center gap-1 ${isDirty ? "invisible" : ""}`}>{file.end}</div>
            {isDirty && (
              <Button
                size="sm"
                disabled={editing.since === "other"}
                busy={editing.isSaving}
                // The field keeps the keyboard.
                onMouseDown={(event) => event.preventDefault()}
                onClick={editing.save}
              >
                Save
              </Button>
            )}
          </div>
        )}
      </FileBar>
      {note && <p className="flex-none bg-muted px-4 py-2 text-sm text-muted-foreground">{note}</p>}
      {editing?.since && !compares && (
        <div className="flex min-h-10 flex-none items-center gap-2 bg-muted px-4 py-1 text-sm">
          <p className="min-w-0 flex-1">{SINCE[editing.since]}</p>
          {editing.since === "changed" ? (
            <Button variant="outline" size="sm" onClick={() => editing.setCompares(true)}>
              Compare
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={editing.discard}>
              Discard
            </Button>
          )}
        </div>
      )}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {compares && <Changes path={path} editing={editing} />}
        {isWritten && (
          // It keeps what can be undone while the changes or the preview are looked at.
          <div className={compares || !isEdited ? "hidden" : "contents"}>
            <EditFile
              {...{ path, text, field, ...written }}
              place={pointed && !left.has(id) ? { key: String(pointed.first), top: ABOVE } : left.get(id)}
              onPlace={(at) => left.set(id, at)}
              onChange={editing.write}
              onSave={editing.save}
            />
          </div>
        )}
        {isEdited || compares ? null : text === "" ? (
          <Empty title="This file is empty" sticker={fileSticker(path)} />
        ) : isTable && !showsLines ? (
          <Suspense>
            <CsvTable path={path} text={text} />
          </Suspense>
        ) : isPicture && !showsLines ? (
          <FilePicture sessionId={session.id} path={path} src={svgSrc(text)} isDraft={editing?.draft !== undefined} />
        ) : (
          <Readable session={session} path={path} text={text} area={area}>
            {!showsLines ? (
              <div data-slot="file-prose" className="mx-auto max-w-3xl px-4 py-2" {...follow}>
                <MessageResponse>{withFrontMatter(text)}</MessageResponse>
              </div>
            ) : (
              <Lines id={id} path={path} text={text} pointed={pointed} list={list} />
            )}
          </Readable>
        )}
        {/* After what it looks in, which has to be there first. */}
        {finds !== undefined && !compares && text !== "" && (showsLines || isMarkdown) && (
          <FindInFile
            file={text}
            showsLines={showsLines}
            {...(isEdited ? written : { area, list })}
            asked={finds}
            isEdited={isEdited}
            onClose={(at) => {
              setFinds(undefined)
              // Only a keyboard that is there already stays. Without a field for it the page would jump.
              if (phone && !(isEdited && document.activeElement instanceof HTMLInputElement)) return
              if (!isEdited) area.current?.focus({ preventScroll: true })
              else if (field.current) {
                // It goes on from what was found.
                if (at) {
                  const from = text.split("\n", at.line - 1).reduce((sum, line) => sum + line.length + 1, at.from)
                  field.current.setSelectionRange(from, from)
                }
                field.current.focus({ preventScroll: true })
              }
            }}
          />
        )}
      </div>
    </div>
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

/** The widest letter. */
const SAMPLE = "W".repeat(20)
const samplesOf = () => ({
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
})
const samples = { code: samplesOf(), prose: samplesOf() }

type LinesProps = {
  id: string
  path: string
  text: string
  pointed: Pointed | undefined
  list: RefObject<VirtualListHandle | null>
}

function Lines({ id, path, text, pointed, list }: LinesProps) {
  const now = useHighlightedSides(path, undefined, text)?.new
  // After a change the lines keep the colours they had, where they still are the same.
  const last = useRef<Coloured>(undefined)
  if (now) last.current = now
  const coloured = last.current
  const lines = useMemo(
    () =>
      linesOf(text).map((line, i): Line => {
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
    pointed && !reached.has(pointed) ? { key: String(Math.min(pointed.first, lines.length)), top: ABOVE } : left.get(id)
  // The colours come a moment later: until then it would flash without them. It does not wait long.
  const waits = !coloured && languageOf(path) !== undefined
  return (
    <div
      data-prose={isProse(path) ? "" : undefined}
      // As far down as in the editor.
      className={`pt-2 ${waits ? "animate-in delay-200 fill-mode-both fade-in" : ""}`}
    >
      <VirtualList
        // One that is open already opens again, at the line.
        key={pointed?.press}
        ref={list}
        items={lines}
        // As `data-row` has it.
        keyOf={({ id }) => String(id)}
        samples={isProse(path) ? samples.prose : samples.code}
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
          <div data-row={id} className={pointed ? "bg-primary/10" : undefined}>
            <CodeLine no={id} text={text} tokens={coloured && tokensOf(coloured, id - 1)} />
          </div>
        )}
      </VirtualList>
    </div>
  )
}
