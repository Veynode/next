import { Sticker, Tool, ToolContent, ToolHeader } from "@veynode/ui"

import type { ChatWork } from "../model"
import { useKept } from "./kept"

/** A piece of work with its state badge (Working / Done / Waiting for you…); opens to its detail. */
export function WorkStep({ work }: { work: ChatWork }) {
  const [open, setOpen] = useKept("work", false)
  return (
    <Tool className="max-w-sm" open={open} onOpenChange={setOpen}>
      <ToolHeader state={work.state} title={work.title} icon={<Sticker kind={work.sticker} size={18} />} />
      <ToolContent>
        <p className="text-muted-foreground">{work.detail}</p>
      </ToolContent>
    </Tool>
  )
}
