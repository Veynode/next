import { isWhole, slashed } from "@veynode/protocol"

/** With the home folder as people write it. */
export const homely = (path: string): string => path.replace(/^(?:[a-z]:)?\/(Users|home)\/[^/]+/i, "~")

/** A path's own name, and where that is. */
export function splitPath(path: string): [name: string, parent: string] {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"))
  return [path.slice(cut + 1), homely(path.slice(0, Math.max(cut, 0)))]
}

/** The first of some paths whose file is called so. */
export const withName = (name: string, paths: readonly string[]): string | undefined =>
  paths.find((path) => path.slice(path.lastIndexOf("/") + 1) === name)

/** Where a path that is written in a folder leads, from the root on. */
export function pathFrom(folder: string, path: string, home?: string): string {
  const from = isWhole(path) ? path : home && /^~[\\/]/.test(path) ? home + path.slice(1) : `${folder}/${path}`
  // `file:///C:/a` has a `/` before the disk.
  const whole = slashed(from.replace(/^\/(?=[a-z]:\/)/i, ""))
  const parts: string[] = []
  for (const part of whole.split("/")) {
    if (part === "..") parts.pop()
    else if (part !== "" && part !== ".") parts.push(part)
  }
  return isWhole(`${parts[0]}/`) ? parts.join("/") : `/${parts.join("/")}`
}
