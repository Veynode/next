import { useQuery } from "@tanstack/react-query"
import { Sticker } from "@veynode/ui"

import type { Place } from "../../../data/nodes"
import { appIconQuery } from "../queries"

/** The icon of an app of that computer, as it has it there. While that is away it may be that of its kind. */
export function DesktopAppIcon({ place, id, size }: { place: Place; id: string; size: number }) {
  const isThere = place.view.status === "online"
  const { data: icon, isError } = useQuery({ ...appIconQuery(place, id), enabled: isThere })
  if (icon === null || (!icon && (isError || !isThere))) return <Sticker kind="monitor" size={size} flat={false} />
  if (!icon) return <span className="flex-none" style={{ width: size, height: size }} />
  return <img src={icon} alt="" draggable={false} className="flex-none" style={{ width: size, height: size }} />
}
