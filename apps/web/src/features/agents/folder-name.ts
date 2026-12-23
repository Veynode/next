import type { Session } from "@veynode/protocol"

import { useNodes } from "../../data/node"
import type { Place } from "../../data/nodes"

/** A folder's own name, as people call it. */
export const folderName = (path: string) => path.split(/[/\\]/).findLast(Boolean) ?? path

export const NO_FOLDER = "No folder"

/** A computer, as the lists call it. */
export const computerName = ({ isHere, name }: Place) => (isHere ? "This computer" : name)

/** Where a session works, in a word or two: its folder if it has one, and the computer if that is another one. */
export function useWhere(): (session: Session) => string {
  const { places } = useNodes()
  return ({ id, cwd, noFolder }) => {
    const place = places.find(({ node }) => node.has(id))
    return [noFolder ? "" : folderName(cwd), place?.id === undefined ? "" : place.name].filter(Boolean).join(" · ")
  }
}
