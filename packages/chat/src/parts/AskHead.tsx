import { ChevronDownIcon } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@veynode/ui"
import type { ReactNode } from "react"

type AskHeadProps = {
  icon: ReactNode
  title: string
  /** How it stands, in a line. */
  state: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  /** What there is to unfold. */
  children: ReactNode
}

/** The head of a card that asks the person for something: what, how that stands, and on a click the rest. */
export function AskHead({ icon, title, state, open, onOpenChange, children }: AskHeadProps) {
  return (
    <Collapsible className="flex items-start gap-3" open={open} onOpenChange={onOpenChange}>
      {icon}
      <div className="min-w-0 flex-1">
        <h4 data-fold-row="" className="text-sm font-semibold">
          <CollapsibleTrigger className="flex w-full items-start gap-1 text-left">
            <span className="min-w-0 flex-1">{title}</span>
            <ChevronDownIcon data-chevron className="h-lh w-4 flex-none text-muted-foreground" />
          </CollapsibleTrigger>
        </h4>
        <div data-slot="takeover-state">{state}</div>
        <CollapsibleContent>
          <div className="flex flex-col gap-0.5 pt-2.5 text-sm text-muted-foreground">{children}</div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  )
}
