import { useQuery } from "@tanstack/react-query"
import { serverOfKey } from "@veynode/protocol"
import { AppSticker, ROW_STICKER } from "@veynode/ui"

import { usePlace, usePlaceAt } from "../data/node"
import type { Place } from "../data/nodes"

type AppIconProps = {
  /** The computer the server is on. */
  place: Place
  /** The MCP server's name. All its Apps have its icon. */
  server: string
  size: number | "row"
}

/** The icon of an MCP server and its Apps: its own, the logo of the service it is of, or a letter. */
export function AppIcon({ place, server, size }: AppIconProps) {
  const target = place.view.servers.find(({ name }) => name === server)?.target ?? ""
  const { data: logo, isLoading } = useQuery({
    queryKey: ["logo", place.id ?? null, server, target],
    queryFn: () => place.node.request("server/logo", { name: server }),
    enabled: target !== "",
    staleTime: Infinity,
    gcTime: Infinity,
    retryOnMount: false,
  })
  const side = size === "row" ? ROW_STICKER : size
  // Not the letter first: it would turn into the logo before the person's eyes.
  if (isLoading) return <span className="flex-none" style={{ width: side, height: side }} />
  return <AppSticker name={server} logo={logo ?? undefined} size={size} flat={false} />
}

/** `server`: its `serverKey`. */
type SessionAppIconProps = Omit<AppIconProps, "place"> & { sessionId: string }

/** The same, where only the chat is known that the App is in. Of a computer that is gone it is the letter. */
export function SessionAppIcon({ sessionId, server, size }: SessionAppIconProps) {
  const { name, of } = serverOfKey(server)
  const own = usePlace(sessionId)
  const other = usePlaceAt(of)
  const place = of === undefined ? own : other
  if (!place) return <AppSticker name={name} size={size} flat={false} />
  return <AppIcon place={place} server={name} size={size} />
}
