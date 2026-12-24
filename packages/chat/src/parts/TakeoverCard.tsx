import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react"
import { Badge, Button, Collapsible, CollapsibleContent, CollapsibleTrigger, Spinner, Sticker } from "@veynode/ui"

import type { ChatTakeover, TakeoverState } from "../model"
import { useKept } from "./kept"

/** What the person does with a request for help. Giving it back happens where they work (TakeoverBar). */
export type TakeoverAction = "take" | "run" | "later" | "skip"

export type TakeoverCardProps = {
  takeover: ChatTakeover
  /** What it is kept as, where one row can have several. */
  name?: string | undefined
  /** It can be put off. */
  postpones?: boolean | undefined
  /** It is done on another page, which the person can go back to. Otherwise it is on the screen in front of them. */
  away?: boolean | undefined
  onAction?: ((action: TakeoverAction) => void) | undefined
}

const labels: Record<TakeoverState, string> = {
  waiting: "Waiting for you",
  later: "Postponed",
  active: "You are in control",
  running: "Running",
  checking: "Checking",
  done: "Done",
  ended: "Ended",
  failed: "Did not work",
  skipped: "Skipped",
}

/** What the person goes back to, by its sticker. */
const PLACES: Partial<Record<ChatTakeover["sticker"], string>> = { terminal: "terminal", globe: "page" }

function StateBadge({ state }: { state: TakeoverState }) {
  return (
    <Badge data-slot="takeover-state" data-state={state} variant="secondary" className="shrink-0 gap-1.5">
      {state === "waiting" && <span data-state-dot="waiting" />}
      {state === "later" && <span data-state-dot="idle" />}
      {(state === "checking" || state === "running") && <Spinner className="size-3" />}
      {state === "done" && <CheckIcon className="size-3" />}
      {(state === "failed" || state === "skipped") && <XIcon className="size-3" />}
      {labels[state]}
    </Badge>
  )
}

/**
 * The agent is stuck on something only the person can do (a login, a code, a system prompt). It
 * says what to do, and on a click why and when that is enough; the person takes over, puts it off,
 * or tells it to find another way. Controlled: the state lives in the model.
 */
export function TakeoverCard({ takeover, name = "", postpones = true, away = true, onAction }: TakeoverCardProps) {
  const { state, command } = takeover
  const open = state === "waiting" || state === "later"
  const [told, setTold] = useKept(`${name} takeover`, false)
  return (
    <section data-slot="takeover" data-state={state} aria-label={takeover.task}>
      <Collapsible className="flex items-start gap-3" open={told} onOpenChange={setTold}>
        <Sticker kind={takeover.sticker} size={32} />
        <div className="min-w-0 flex-1">
          <h4 data-fold-row="" className="text-sm font-semibold">
            <CollapsibleTrigger className="flex w-full items-start gap-1 text-left">
              <span className="min-w-0">{takeover.task}</span>
              <ChevronDownIcon data-chevron className="h-lh w-4 flex-none text-muted-foreground" />
            </CollapsibleTrigger>
          </h4>
          <div className="mt-1.5 flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
            <StateBadge state={state} />
            <span className="truncate">{takeover.place}</span>
          </div>
          <CollapsibleContent>
            <div className="flex flex-col gap-0.5 pt-2.5 text-sm text-muted-foreground">
              <p>{takeover.reason}</p>
              <p>Done when: {takeover.until}</p>
              {state === "waiting" && takeover.waited && <p>{takeover.waited}</p>}
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>
      {command !== undefined && (
        <code data-slot="takeover-command" aria-label="Command">
          {command}
        </code>
      )}
      {takeover.note && <p className="text-sm text-muted-foreground">You said: {takeover.note}</p>}
      {open && (
        <div className="flex items-center gap-2">
          {/* Its words, not its unseen edge, line up with the card. */}
          <Button variant="ghost" className="mr-auto -ml-3" onClick={() => onAction?.("skip")}>
            Another way
          </Button>
          {state === "waiting" && postpones && (
            <Button variant="outline" onClick={() => onAction?.("later")}>
              Later
            </Button>
          )}
          {command !== undefined && (
            <Button variant="outline" onClick={() => onAction?.("take")}>
              Open terminal
            </Button>
          )}
          <Button onClick={() => onAction?.(command === undefined ? "take" : "run")}>
            {command !== undefined ? "Run" : takeover.sticker === "globe" ? "Open the page" : "Take over"}
          </Button>
        </div>
      )}
      {(state === "active" || state === "running") && away && (
        <Button data-takeover-return variant="outline" className="w-full" onClick={() => onAction?.("take")}>
          Back to the {PLACES[takeover.sticker] ?? "screen"}
        </Button>
      )}
      {/* As high as the buttons that were there. */}
      {state === "active" && !away && (
        <p className="flex h-8 items-center text-sm text-muted-foreground">
          <span className="truncate">Do it on this screen, then press Done below</span>
        </p>
      )}
    </section>
  )
}
