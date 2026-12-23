import { CodeBlock, Collapsible, CollapsibleContent, CollapsibleTrigger, Terminal } from "@veynode/ui"
import { ChevronDownIcon } from "lucide-react"

import { useKept } from "../parts/kept"
import { AttachedFile } from "./AttachedFile"
import type { SentText } from "./timeline"

/** A text that went with a message, such as an element of a page. It is a file of the message, and opens to the text. */
export function SentTextPart({ id, name, as, sticker, detail, text }: SentText & { id: string; name: string }) {
  const [open, setOpen] = useKept(`${id} open`, false)
  return (
    <Collapsible data-slot="sent-text" open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger
        tabIndex={-1}
        className="group/sent flex w-full min-w-0 items-center justify-between gap-2 pr-3 text-left outline-none"
      >
        <AttachedFile name={name} detail={detail} sticker={sticker} className="py-2 pl-2.5" />
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-data-panel-open/sent:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        {as === "terminal" ? (
          <Terminal output={text} />
        ) : (
          <CodeBlock
            code={text}
            language={as === "html" ? "html" : "txt"}
            label={`What the agent was told of ${name}`}
          />
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}
