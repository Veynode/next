import { Bubble, BubbleContent, Terminal } from "@veynode/ui"

import { useKept } from "../parts/kept"
import { ShowMore } from "./ShowMore"
import type { Ran } from "./timeline"

/** A command the person ran, and under it what it printed: a message of theirs, in the letters of a terminal. */
export function SentCommand({ id, short, ...whole }: Ran & { id: string }) {
  const [open, setOpen] = useKept(`${id} open`, false)
  return (
    <Bubble align="end" variant="muted">
      <BubbleContent>
        <Terminal {...(open ? whole : (short ?? whole))} />
        {short && <ShowMore open={open} onOpenChange={setOpen} />}
      </BubbleContent>
    </Bubble>
  )
}
