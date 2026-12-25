import type { FileListing } from "@veynode/protocol"

import { pathFrom } from "../paths"

const PICTURE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i

/** The folder a file is in, from the chat's folder on, as `file/list` takes it. Undefined: it is not in there. */
export function folderIn(cwd: string, path: string): string | undefined {
  const root = `${pathFrom("/", cwd)}/`
  // The agent may have written it from the chat's folder on.
  const whole = pathFrom(cwd, path)
  if (!whole.startsWith(root)) return undefined
  return whole.slice(root.length).split("/").slice(0, -1).join("/")
}

/** The pictures in the folder of one, in the order of the tree. That one is always among them. */
export function picturesBeside(listing: FileListing | undefined, path: string): string[] {
  const folder = path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1)
  const all = (listing?.folders[0]?.entries ?? [])
    .filter(({ name, folder: isFolder }) => !isFolder && PICTURE.test(name))
    .map(({ name }) => folder + name)
  return all.includes(path) ? all : [path]
}
