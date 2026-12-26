import { inFolder, type Session } from "@veynode/protocol"
import { useMode } from "@veynode/navigation/react"
import type { ReactNode } from "react"

import { homely, splitPath } from "../paths"

export type FileProps = {
  session: Session
  path: string
  /** It is a tab by itself, where a link points at lines of it. */
  isTab?: boolean | undefined
  /** Before its path. */
  start?: ReactNode
  /** After what can be done with every file. */
  end?: ReactNode
}

/** Where the file is, and what can be done with it. */
export function FileBar({
  session,
  path,
  isTab = false,
  start,
  end,
  mark,
  children,
}: FileProps & { /** Right after its path. */ mark?: ReactNode; children?: ReactNode }) {
  const phone = useMode() === "stack"
  return (
    <div className="flex h-10 flex-none items-center gap-1 pr-2 pl-4 max-md:h-12 has-[>button:first-child]:pl-2 in-data-stack-tight:hidden">
      {start}
      <span className="flex min-w-0 flex-1 items-center">
        <span className="truncate text-xs text-muted-foreground max-md:text-sm" title={path}>
          {/* Among the files there is no room for more, and no title that has its name. */}
          {phone && !isTab ? splitPath(path)[0] : homely(inFolder(path, session.cwd))}
        </span>
        {mark}
      </span>
      {children}
      {end}
    </div>
  )
}
