import { useAtom } from "jotai"
import { useEffect } from "react"

import { savedAtom } from "../../shell/use-saved"

const SEEN_MS = 4000
const seenAtom = savedAtom("desktop-zoom-hint", (saved) => saved === true)

/** Once, on the picture: no button says that it can be made larger. */
export function ZoomHint() {
  const [seen, setSeen] = useAtom(seenAtom)
  useEffect(() => {
    if (seen) return
    const timer = setTimeout(() => setSeen(true), SEEN_MS)
    return () => clearTimeout(timer)
  }, [seen, setSeen])
  if (seen) return undefined
  return (
    <p className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto hidden w-fit animate-in rounded-full bg-black/65 px-3 py-1 text-xs text-white fade-in pointer-coarse:block">
      Pinch to zoom
    </p>
  )
}
