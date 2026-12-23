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
