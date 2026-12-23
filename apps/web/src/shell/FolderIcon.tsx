import { Sticker } from "@veynode/ui"

import type { Place } from "../data/nodes"
import { lookOf } from "./look"

type FolderIconProps = { place: Place; path: string | undefined; size: number | "row"; flat?: boolean }

/**
 * A folder's icon: the one it was given on its computer, or the usual one. Without a folder it is a loose page. `flat`
 * is as a `Sticker` has it.
 */
export function FolderIcon({ place, path, size, flat }: FolderIconProps) {
  if (path === undefined) return <Sticker kind="doc" color="steel" size={size} flat={flat} />
  return <Sticker {...lookOf(place.view.folderIcons[path], "folder")} size={size} flat={flat} />
}
