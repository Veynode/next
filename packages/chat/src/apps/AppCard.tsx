import { AppSticker, Spinner } from "@veynode/ui"
import { ArrowUpRightIcon } from "lucide-react"
import { createContext, type ReactNode, use } from "react"

import type { ChatApp } from "./bridge"

/** Draws an App in the place of the tool call that brought it. Without one, the call is a line like the others. */
export const AppsContext = createContext<((app: ChatApp) => ReactNode) | null>(null)

/** Draws the icon of an MCP server and its Apps, by the server's name. Without one it is a letter. */
export const AppIconContext = createContext((server: string, size: number): ReactNode => (
  <AppSticker name={server} size={size} />
))

export type AppCardProps = {
  app: ChatApp
  /** The App is what the bench shows now. */
  shown?: boolean | undefined
  onOpen?: (() => void) | undefined
}

/**
 * An MCP App in the conversation: which one, from which server, and the way to it. The App itself runs in the bench, or
 * the last one in its place (`InlineApp`). Drawn from its props alone, and always as high, whatever the App does: a long
 * list knows the height before it draws the card.
 */
export function AppCard({ app, shown = false, onOpen }: AppCardProps) {
  return (
    <button
      type="button"
      data-slot="app-card"
      data-shown={shown || undefined}
      aria-label={`Open ${app.title}`}
      onClick={onOpen}
    >
      {use(AppIconContext)(app.server, 32)}
      <span className="flex min-w-0 flex-1 flex-col text-sm">
        <span className="truncate font-medium">{app.title}</span>
        <span className="truncate text-muted-foreground">{stateOf(app, shown)}</span>
      </span>
      {app.result === undefined ? (
        <Spinner className="size-4 flex-none text-muted-foreground" />
      ) : (
        <ArrowUpRightIcon className="size-4 flex-none text-muted-foreground" />
      )}
    </button>
  )
}

function stateOf({ title, server, result }: ChatApp, shown: boolean): string {
  if (shown) return "Open beside the chat"
  // Some are called as their server is.
  const from = server === title ? "App" : server
  return result === null ? `${from} · No result` : from
}
