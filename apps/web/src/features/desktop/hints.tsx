import { useAtom } from "jotai"
import { type ReactNode, useEffect, useState } from "react"

import { savedAtom } from "../../shell/use-saved"

const SEEN_MS = 4000
const seenAtom = savedAtom("desktop-zoom-hint", (saved) => saved === true)

/** On the lower edge of the picture. */
function Hint({ className, children }: { className: string; children: ReactNode }) {
  return (
    <p
      className={`pointer-events-none absolute inset-x-0 bottom-3 mx-auto hidden w-fit animate-in rounded-full bg-black/65 px-3 py-1 text-xs text-white fade-in ${className}`}
    >
      {children}
    </p>
  )
}

/** Each time the picture fills the screen: the buttons, and what says it beside them, are gone then. */
export function LeaveHint({ keys }: { keys: string }) {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSeen(true), SEEN_MS)
    return () => clearTimeout(timer)
  }, [])
  if (seen) return undefined
  return <Hint className="pointer-fine:block">{keys} for the buttons</Hint>
}

/** Once, on the picture: no button says that it can be made larger. */
export function ZoomHint() {
  const [seen, setSeen] = useAtom(seenAtom)
  useEffect(() => {
    if (seen) return
    const timer = setTimeout(() => setSeen(true), SEEN_MS)
    return () => clearTimeout(timer)
  }, [seen, setSeen])
  if (seen) return undefined
  return <Hint className="pointer-coarse:block">Pinch to zoom</Hint>
}
