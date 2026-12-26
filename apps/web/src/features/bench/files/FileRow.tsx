import { Button, fileSticker, Sticker } from "@veynode/ui"
import { ChevronRightIcon } from "lucide-react"
import type { ReactNode } from "react"

import type { Mark } from "./tree"

const marks: Record<Mark, { sign: string; says: string; look: string }> = {
  new: { sign: "A", says: "New", look: "text-(--done)" },
  changed: { sign: "M", says: "Changed", look: "text-(--waiting)" },
  conflict: { sign: "!", says: "In conflict", look: "text-(--failed)" },
  inside: { sign: "•", says: "Has changes", look: "text-(--waiting)" },
}

/** So much further in is what a folder has. */
export const STEP = 14

type FileRowProps = {
  path: string
  name: string
  /** Where it is, if its place does not say so. */
  detail?: string | undefined
  depth?: number
  folder?: boolean
  open?: boolean
  ignored?: boolean
  mark?: Mark | undefined
  /** Before that. */
  children?: ReactNode
  /** It is the one that is shown. */
  chosen?: boolean
  onClick?: () => void
}

export function FileRow(props: FileRowProps) {
  const { path, name, detail, depth, folder, open, ignored, mark, chosen, children, onClick } = props
  const { sign, says, look } = (mark && marks[mark]) ?? {}
  return (
    <Button
      data-wide
      // The sample for the heights has none: the arrows go past it.
      data-file={path || undefined}
      variant="ghost"
      title={path}
      aria-expanded={folder ? open : undefined}
      aria-current={chosen || undefined}
      className="h-8 w-full justify-start gap-2 pr-2.5 font-normal not-hover:aria-expanded:bg-transparent aria-[current]:bg-muted max-md:h-11 max-md:text-base"
      style={{ paddingLeft: 8 + STEP * (depth ?? 0) }}
      onClick={onClick}
    >
      {/* In the tree the files stand under the folders. */}
      {depth !== undefined && (
        <span className="-mr-1 grid size-3.5 flex-none place-items-center text-muted-foreground">
          {folder && (
            <ChevronRightIcon className="size-3.5 transition-[rotate] duration-150 in-aria-expanded:rotate-90" />
          )}
        </span>
      )}
      <Sticker
        kind={folder ? "folder" : fileSticker(name)}
        size={20}
        flat={false}
        className={`max-md:size-6! ${ignored ? "opacity-50" : ""}`}
      />
      <span
        className={`truncate ${detail === undefined ? "flex-1 text-left" : ""} ${ignored ? "text-muted-foreground" : (look ?? "")}`}
      >
        {name}
      </span>
      {detail !== undefined && (
        <span className="min-w-0 flex-1 truncate text-left text-xs text-muted-foreground">{detail}</span>
      )}
      {children}
      {sign && (
        <span className={`w-3 flex-none text-center text-xs ${look}`} title={says}>
          <span aria-hidden>{sign}</span>
          <span className="sr-only">{says}</span>
        </span>
      )}
    </Button>
  )
}
