import { useQuery } from "@tanstack/react-query"
import { Sticker } from "@veynode/ui"
import { useCallback, useState } from "react"

import type { Place } from "../../../data/nodes"
import { appIconQuery } from "../queries"

/**
 * The icon of an app of that computer, as it has it there. While that is away it may be that of its kind. It is asked for
 * once its place is in sight: a computer makes each by itself, and a menu may have a row for all its apps.
 */
export function DesktopAppIcon({ place, id, size }: { place: Place; id: string; size: number }) {
  const isThere = place.view.status === "online"
  const [isSeen, setSeen] = useState(false)
  const watch = useCallback((it: HTMLSpanElement) => {
    const seen = new IntersectionObserver((all) => all.some((one) => one.isIntersecting) && setSeen(true))
    seen.observe(it)
    return () => seen.disconnect()
  }, [])
  const { data: icon, isError } = useQuery({ ...appIconQuery(place, id), enabled: isThere && isSeen })
  if (icon === null || (!icon && (isError || !isThere))) return <Sticker kind="monitor" size={size} flat={false} />
  if (!icon) return <span ref={watch} className="flex-none" style={{ width: size, height: size }} />
  return <img src={icon} alt="" draggable={false} className="flex-none" style={{ width: size, height: size }} />
}
