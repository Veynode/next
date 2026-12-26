import { keepPreviousData, useQuery } from "@tanstack/react-query"
import type { Session } from "@veynode/protocol"
import { SearchInput } from "@veynode/ui"
import { heightSample, VirtualList, type VirtualListPosition } from "@veynode/virtual-list"
import { type KeyboardEvent, useMemo } from "react"

import { Empty } from "../../../shell/Page"
import { splitPath } from "../paths"
import { Pending } from "../Pending"
import { foundQuery, listingQuery, useFollowed } from "../queries"
import { NotSaved } from "../file/NotSaved"
import { useGit } from "../use-git"
import { FileRow, STEP } from "./FileRow"
import { useLook } from "./look"
import { type Mark, marksOf, rowsOf, seenFolders } from "./tree"

const NO_MARKS: ReadonlyMap<string, Mark> = new Map()

/** The files of a chat's folder, to walk through or to look for one by its name. */
export function FileTree({ session }: { session: Session }) {
  const [{ text }, change] = useLook(session.id)
  const git = useGit(session.id)
  const marks = useMemo(() => (git ? marksOf(git.uncommitted.files, git.folder) : NO_MARKS), [git])
  const wanted = text.trim()
  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={walk}>
      <div className="flex-none px-2 py-1.5">
        <SearchInput label="Find a file" value={text} onChange={(e) => change({ text: e.target.value })} />
      </div>
      {wanted ? <Found session={session} text={wanted} marks={marks} /> : <Tree session={session} marks={marks} />}
    </div>
  )
}

/**
 * The arrows go from row to row, as in any tree of files; to the right and left they open and close a folder. Return in
 * the field takes the first file.
 */
function walk(e: KeyboardEvent<HTMLElement>) {
  if (e.nativeEvent.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey) return
  const field = e.currentTarget.querySelector("input")
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-file]")]
  const isField = e.target === field
  const at = rows.indexOf(e.target as HTMLElement)
  if (!isField && at < 0) return
  const row = rows[at]
  const go = () => {
    if (e.key === "ArrowDown") return rows[at + 1]?.focus()
    if (e.key === "ArrowUp" && row) return (rows[at - 1] ?? field)?.focus()
    if (e.key === "Enter" && isField) return field?.value.trim() ? rows[0]?.click() : undefined
    if (e.key === "ArrowRight" && row?.ariaExpanded === "false") return row.click()
    if (e.key !== "ArrowLeft" || !row) return false
    if (row.ariaExpanded === "true") return row.click()
    const around = row.dataset.file?.replace(/\/?[^/]*$/, "")
    return rows.find(({ dataset }) => dataset.file === around)?.focus()
  }
  if (go() !== false) e.preventDefault()
}

/** All rows are as high as this one. */
const samples = { row: heightSample(<FileRow path="" name="Sample" />) }

/** Where each tree was left, for as long as this page is there. */
const left = new Map<string, VirtualListPosition>()

type ListProps = { session: Session; marks: ReadonlyMap<string, Mark> }

function Tree({ session: { id, cwd }, marks }: ListProps) {
  const [{ open, file }, change] = useLook(id)
  const folders = useMemo(() => seenFolders(open), [open])
  const { data, isPlaceholderData, error } = useQuery({
    ...listingQuery(id, folders),
    ...useFollowed(),
    placeholderData: keepPreviousData,
  })
  const rows = useMemo(
    () => (data ? rowsOf(data, open, marks, !isPlaceholderData) : []),
    [data, open, marks, isPlaceholderData],
  )
  const press = (path: string, folder: boolean) => {
    if (!folder) return change({ file: path })
    const now = new Set(open)
    if (!now.delete(path)) now.add(path)
    change({ open: now })
  }
  if (!data) return <Pending sessionId={id} error={error} />
  if (rows[0]?.note !== undefined)
    return <Empty title={data.folders.length > 0 ? "This folder is empty" : rows[0].note} />
  return (
    <div className={listLook}>
      <VirtualList
        items={rows}
        samples={samples}
        height={(_row, _width, by) => by.row}
        defaultPosition={left.get(id)}
        onPositionChange={(at) => (at ? left.set(id, at) : left.delete(id))}
      >
        {({ id: path, name, note, ...row }) =>
          note === undefined ? (
            <FileRow {...row} path={path} name={name} chosen={path === file} onClick={() => press(path, row.folder)}>
              {!row.folder && <NotSaved sessionId={id} path={`${cwd}/${path}`} />}
            </FileRow>
          ) : (
            <p
              className="flex h-8 items-center text-sm text-muted-foreground max-md:h-11"
              style={{ paddingLeft: 26 + STEP * row.depth }}
            >
              {note}
            </p>
          )
        }
      </VirtualList>
    </div>
  )
}

function Found({ session: { id, cwd }, text, marks }: ListProps & { text: string }) {
  const [{ file }, change] = useLook(id)
  const { data, error } = useQuery({ ...foundQuery(id, text), placeholderData: keepPreviousData })
  if (!data) return <Pending sessionId={id} error={error} />
  if (data.paths.length === 0) return <Empty title="No file matches" />
  return (
    <div className={listLook}>
      <VirtualList
        // Another search is read from its start.
        key={text}
        items={data.paths.map((path) => ({ id: path }))}
        samples={samples}
        height={(_row, _width, by) => by.row}
      >
        {({ id: path }) => {
          const [name, detail] = splitPath(path)
          return (
            <FileRow
              path={path}
              name={name}
              detail={detail}
              mark={marks.get(path)}
              chosen={path === file}
              onClick={() => change({ file: path })}
            >
              <NotSaved sessionId={id} path={`${cwd}/${path}`} />
            </FileRow>
          )
        }}
      </VirtualList>
      {data.more && <p className="px-2.5 py-2 text-xs text-muted-foreground">Not all files are shown</p>}
    </div>
  )
}

const listLook = "min-h-0 flex-1 overflow-y-auto px-2 pb-[calc(var(--stack-inset-bottom,0px)+16px)]"
