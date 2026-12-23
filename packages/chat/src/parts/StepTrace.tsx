import { cn } from "cn"
import { Sticker, Trace, TraceIcon, TraceLine, TraceTitle } from "@veynode/ui"

import type { ChatStep } from "../model"

/** What a Bot did under its message, one line each, each with its object's flat sticker. */
export function StepTrace({ steps, className }: { steps: ChatStep[]; className?: string | undefined }) {
  return (
    <Trace className={cn("gap-1 px-3", className)}>
      {steps.map((step) => (
        <TraceLine key={step.text}>
          <TraceIcon>
            <Sticker kind={step.sticker} size={18} />
          </TraceIcon>
          <TraceTitle>{step.text}</TraceTitle>
        </TraceLine>
      ))}
    </Trace>
  )
}
