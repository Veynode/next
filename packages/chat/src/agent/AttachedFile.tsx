import { fileSticker, Sticker, type StickerKind } from "@veynode/ui"
import { cn } from "cn"
import { use } from "react"

import { AppIconContext } from "../apps/AppCard"
import { sizeOf } from "./attachments"

export type AttachedFileProps = {
  name: string
  size?: number | undefined
  path?: string | undefined
  /** Not a file, but what this App said: the `serverKey` of the MCP server it is from. */
  app?: string | undefined
  /** Not a file: what it is, and its sticker. */
  detail?: string | undefined
  /** Null: something else stands before it. */
  sticker?: StickerKind | null | undefined
  className?: string | undefined
}

/** A file that goes with a message: its sticker, its name, and what kind and how large it is. Or an App, or a text. */
export function AttachedFile(props: AttachedFileProps) {
  const { name, size, path, app, detail, sticker, className } = props
  const appIcon = use(AppIconContext)
  const [, ending] = /\.([^.]{1,8})$/.exec(name) ?? []
  return (
    <div
      data-slot="attached-file"
      className={cn("flex max-w-full min-w-0 items-center gap-2.5 rounded-2xl", className)}
    >
      {app !== undefined
        ? appIcon(app, 32)
        : sticker !== null && <Sticker kind={sticker ?? fileSticker(name)} size={32} />}
      <span className="flex min-w-0 flex-col text-sm">
        <span className="truncate font-medium" title={path ?? name}>
          {name}
        </span>
        <span className="truncate text-muted-foreground">
          {detail ??
            ([ending?.toUpperCase(), size !== undefined && sizeOf(size)].filter(Boolean).join(" · ") ||
              (app === undefined ? "File" : "App"))}
        </span>
      </span>
    </div>
  )
}
