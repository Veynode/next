import {
  CodeBlock,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  duration,
  ease,
  Terminal,
  useReducedMotion,
} from "@veynode/ui"
import { ChevronDownIcon } from "lucide-react"
import { type ReactNode, useLayoutEffect, useRef } from "react"

import { useKept } from "../parts/kept"
import { AttachedFile } from "./AttachedFile"
import type { SentText } from "./timeline"

type SentTextPartProps = SentText & { id: string; name: string; picture?: ReactNode }

/**
 * A text that went with a message, such as an element of a page. It is a file of the message, and opens to the text.
 * `picture`: what shows it, in place of its sticker, with a press of its own.
 */
export function SentTextPart({ id, name, as, sticker, detail, text, picture }: SentTextPartProps) {
  const [open, setOpen] = useKept(`${id} open`, false)
  const card = useRef<HTMLDivElement>(null)
  const width = useRef<number>(undefined)
  const still = useReducedMotion()
  // Its width goes along with its height.
  useLayoutEffect(() => {
    const [from, to] = [width.current, card.current?.offsetWidth]
    width.current = undefined
    if (from === undefined || to === undefined || still) return
    card.current?.animate(
      { width: [`${from}px`, `${to}px`] },
      { duration: duration.glide * 1000, easing: `cubic-bezier(${ease.out.join()})` },
    )
  }, [open, still])
  return (
    <Collapsible
      ref={card}
      data-slot="sent-text"
      open={open}
      onOpenChange={(to) => {
        width.current = card.current?.offsetWidth
        setOpen(to)
      }}
    >
      <div data-slot="sent-head">
        {picture}
        <CollapsibleTrigger
          tabIndex={-1}
          className="group/sent flex min-w-0 flex-1 items-center justify-between gap-2 pr-3 text-left outline-none"
        >
          <AttachedFile name={name} detail={detail} sticker={picture ? null : sticker} className="py-2 pl-2.5" />
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-data-panel-open/sent:rotate-180" />
        </CollapsibleTrigger>
      </div>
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
