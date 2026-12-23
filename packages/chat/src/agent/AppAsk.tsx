import type { Answer } from "@veynode/protocol"
import { Button, CodeBlock } from "@veynode/ui"

import type { ToolItem } from "./timeline"

export type AppAskProps = {
  /** What the App wants to do. It has a question. */
  call: ToolItem
  busy: boolean
  onAnswer: (answer: Answer) => void
}

/**
 * Over the foot of an App that waits until the person allows something, where it hides the conversation that asks this.
 * What it would do is there to read, for the App itself could say anything.
 */
export function AppAsk({ call, busy, onAnswer }: AppAskProps) {
  const sent = sentIn(call)
  return (
    <section data-slot="app-ask" aria-label="The App asks">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <span data-state-dot="waiting" className="shrink-0" />
          Allow this?
        </h3>
        <p className="text-sm wrap-anywhere text-muted-foreground">{call.title}</p>
      </div>
      {sent && <CodeBlock code={sent} language="json" label="What it sends" className="w-full" />}
      <div className="flex flex-wrap justify-end gap-2">
        {call.ask?.options
          // The way forward is last, as in a dialog.
          .toReversed()
          .map(({ optionId, name, kind }) => (
            <Button
              key={optionId}
              variant={kind === "allow_once" ? "default" : "outline"}
              className="max-sm:flex-1"
              disabled={busy}
              onClick={() => onAnswer({ kind: "option", optionId })}
            >
              {name}
            </Button>
          ))}
      </div>
    </section>
  )
}

/** The arguments of the call, as the node wrote them down. Undefined for a call without any. */
function sentIn({ content }: ToolItem): string | undefined {
  const [first] = content
  const text = first?.type === "content" && first.content.type === "text" ? first.content.text : ""
  const code = /^```json\n([\s\S]*)\n```$/.exec(text)?.[1]
  return code === "{}" ? undefined : code
}
