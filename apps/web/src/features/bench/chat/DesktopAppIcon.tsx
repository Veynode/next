import { useQuery } from "@tanstack/react-query"
import { Sticker } from "@veynode/ui"

import type { Place } from "../../../data/nodes"
import { appIconQuery } from "../queries"

/** The icon of an app of that computer, as it has it there. */
export function DesktopAppIcon({ place, id, size }: { place: Place; id: string; size: number }) {
  const { data: icon } = useQuery(appIconQuery(place, id))
  if (icon === null) return <Sticker kind="monitor" size={size} flat={false} />
  if (!icon) return <span className="flex-none" style={{ width: size, height: size }} />
  return <img src={icon} alt="" draggable={false} className="flex-none" style={{ width: size, height: size }} />
}
