import type { FileListing } from "@veynode/protocol"

import type { GitFile, GitStatus } from "../use-git"

/** How a file is against the last commit. `inside`: a folder with such files. */
export type Mark = "new" | "changed" | "conflict" | "inside"

/** The folders around a path. */
const above = (path: string) =>
  path
    .split("/")
    .slice(0, -1)
    .map((_, i, parts) => parts.slice(0, i + 1).join("/"))

/** Where a chat's folder is in its repository. Undefined: that is not known. */
export const folderIn = ({ top, folder }: Pick<GitStatus, "top" | "folder">, cwd: string): string | undefined =>
  folder ?? (top === cwd ? "" : undefined)

/** What Git says of the files in `folder`, which is where the paths of the tree start. */
export function marksOf(files: readonly GitFile[], folder: string): ReadonlyMap<string, Mark> {
  const marks = new Map<string, Mark>()
  for (const { path, kind } of files) {
    if (!path.startsWith(folder)) continue
    const here = path.slice(folder.length)
    // A deleted one is in no list, but the folder it was in is.
    if (kind !== "deleted") marks.set(here, kind)
    for (const around of above(here)) marks.set(around, "inside")
  }
  return marks
}

/** The folders to ask for: the first, and the open ones that can be seen. */
export const seenFolders = (open: ReadonlySet<string>): string[] => [
  "",
  ...[...open].filter((path) => above(path).every((around) => open.has(around))).sort(),
]

export type TreeRow = {
  /** Its path. */
  id: string
  name: string
  depth: number
  folder: boolean
  open: boolean
  ignored: boolean
  mark: Mark | undefined
  /** In place of what an open folder has. */
  note: string | undefined
}

/** The tree as it is drawn, row by row. `settled`: the listing is the answer for these open folders. */
export function rowsOf(
  { folders }: FileListing,
  open: ReadonlySet<string>,
  marks: ReadonlyMap<string, Mark>,
  settled: boolean,
): TreeRow[] {
  const listed = new Map(folders.map(({ path, entries }) => [path, entries]))
  const inside = (folder: string, depth: number, ignored: boolean): TreeRow[] => {
    const entries = listed.get(folder)
    if (!entries?.length) {
      if (!entries && !settled) return []
      const note = entries ? "Empty" : "This folder cannot be opened"
      return [{ id: `${folder}/`, name: "", depth, folder: false, open: false, ignored: false, mark: undefined, note }]
    }
    return entries.flatMap((entry) => {
      const id = folder ? `${folder}/${entry.name}` : entry.name
      const row: TreeRow = {
        id,
        name: entry.name,
        depth,
        folder: entry.folder === true,
        open: entry.folder === true && open.has(id),
        // What is in an ignored folder is, too.
        ignored: ignored || entry.ignored === true,
        mark: marks.get(id),
        note: undefined,
      }
      return row.open ? [row, ...inside(id, depth + 1, row.ignored)] : [row]
    })
  }
  return inside("", 0, false)
}
