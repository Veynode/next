import { useEffect, useState } from "react"

/**
 * What a line opens to, which is only asked for while it is open, and again when it is another `version`. `read` is the
 * same function for the same text. `none`: there is nothing to see in it.
 */
export function useText<Text>(
  read: () => Promise<Text>,
  version: string | undefined,
  defaultOpen: boolean,
  none = false,
) {
  const [pressed, setPressed] = useState(defaultOpen)
  const wanted = pressed && !none
  const [text, setText] = useState<{ version: string | undefined; is: Text | Error }>()
  const current = text !== undefined && text.version === version
  useEffect(() => {
    // One that failed is asked for again the next time.
    if (!wanted) setText((last) => (last?.is instanceof Error ? { ...last, version: undefined } : last))
    if (!wanted || current) return
    let here = true
    const keep = (is: Text | Error) => here && setText({ version, is })
    read().then(keep, keep)
    return () => {
      here = false
    }
  }, [read, version, wanted, current])
  // It opens once its text is here: the panel glides to the height it has when it starts.
  const [open, setOpen] = useState(defaultOpen)
  if (open !== wanted && (!wanted || current)) setOpen(wanted)
  return {
    /** The text before stays until the next one is here. */
    text: text?.is,
    current,
    open,
    busy: open !== wanted,
    toggle: () => setPressed(!pressed),
  }
}
