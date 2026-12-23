import type { Session } from "@veynode/protocol"

import { usePlace } from "../../data/node"
import { FolderIcon } from "../../shell/FolderIcon"
import { useWhere } from "./folder-name"

/** Where a session works, with its folder's own icon. Without a folder on this computer there is nothing to say. */
export function SessionWhere({ session }: { session: Session }) {
  const place = usePlace(session.id)
  const where = useWhere()(session)
  if (!where) return null
  return (
    <span className="flex min-w-0 items-center gap-1.5" title={session.noFolder ? undefined : session.cwd}>
      {!session.noFolder && <FolderIcon place={place} path={session.cwd} size={20} flat={false} />}
      <span className="truncate">{where}</span>
    </span>
  )
}
