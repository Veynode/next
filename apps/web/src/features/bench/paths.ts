/** A path as a chat has it: one in the chat's folder starts there. */
export const inFolder = (path: string, folder: string): string =>
  path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : path

/** With the home folder as people write it. */
export const homely = (path: string): string => path.replace(/^\/(Users|home)\/[^/]+/, "~")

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
  const whole = path.startsWith("/") ? path : home && path.startsWith("~/") ? home + path.slice(1) : `${folder}/${path}`
  const parts: string[] = []
  for (const part of whole.split("/")) {
    if (part === "..") parts.pop()
    else if (part !== "" && part !== ".") parts.push(part)
  }
  return `/${parts.join("/")}`
}
