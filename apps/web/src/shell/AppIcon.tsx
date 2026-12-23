import { useQuery } from "@tanstack/react-query"
import { AppSticker, ROW_STICKER } from "@veynode/ui"

import { usePlace } from "../data/node"
import type { Place } from "../data/nodes"

type AppIconProps = {
  /** The computer the server is on. */
  place: Place
  /** The MCP server's name. All its Apps have its icon. */
  server: string
  size: number | "row"
}

/** The icon of an MCP server and its Apps: the logo of the service it is of, or a letter. */
export function AppIcon({ place, server, size }: AppIconProps) {
  const target = place.view.servers.find(({ name }) => name === server)?.target ?? ""
  const { data: logo, isLoading } = useQuery({
    queryKey: ["logo", place.id ?? null, server, target],
    queryFn: () => place.node.request("server/logo", { name: server }),
    enabled: target.startsWith("https://"),
    staleTime: Infinity,
    gcTime: Infinity,
    retryOnMount: false,
  })
  const side = size === "row" ? ROW_STICKER : size
  // Not the letter first: it would turn into the logo before the person's eyes.
  if (isLoading) return <span className="flex-none" style={{ width: side, height: side }} />
  return <AppSticker name={server} logo={logo ?? undefined} size={size} flat={false} />
}

type SessionAppIconProps = Omit<AppIconProps, "place"> & { sessionId: string }

/** The same, where only the chat is known that the App is in. */
export function SessionAppIcon({ sessionId, ...icon }: SessionAppIconProps) {
  return <AppIcon place={usePlace(sessionId)} {...icon} />
}
