import { shake } from "@veynode/ui"
import { useEffect, useRef } from "react"

/** For the field with what was refused. It shakes each time: a second refusal is another error, also with the same words. */
export function useShake(refusal: Error | null) {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (refusal && field.current) shake(field.current)
  }, [refusal])
  return field
}
