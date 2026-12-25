import { CheckIcon, ChevronDownIcon, SquareTerminalIcon, XIcon } from "lucide-react"
import { Button, Collapsible, CollapsibleContent, CollapsibleTrigger, Spinner, Sticker } from "@veynode/ui"

import type { ChatTakeover, TakeoverState } from "../model"
import { useKept } from "./kept"

/**
 * What the person does with a request for help. `done`: they did it on the screen before them. Elsewhere they give it
 * back where they work (TakeoverBar). `skip`: the agent goes on without it. `decline`: it is not to be done at all.
 */
export type TakeoverAction = "take" | "run" | "done" | "later" | "skip" | "decline"

export type TakeoverCardProps = {
  takeover: ChatTakeover
  /** What it is kept as, where one row can have several. */
  name?: string | undefined
  /** It can be put off. */
  postpones?: boolean | undefined
  /** It can be refused, and not only skipped. */
  refuses?: boolean | undefined
  /** It is done on another page, which the person can go to. Otherwise it is on the screen in front of them. */
  away?: boolean | undefined
  onAction?: ((action: TakeoverAction) => void) | undefined
}

/** While it waits, the place alone says enough. */
const labels: Record<Exclude<TakeoverState, "waiting">, string> = {
  later: "Postponed",
  active: "You are in control",
  running: "Running",
  checking: "Checking",
  done: "Done",
  ended: "Ended",
  failed: "Did not work",
  skipped: "Skipped",
  declined: "Declined",
}

/** What the person goes to, by its sticker. */
const PLACES: Partial<Record<ChatTakeover["sticker"], string>> = { terminal: "terminal", globe: "page" }

function StateSign({ state }: { state: TakeoverState }) {
  if (state === "waiting") return <span data-state-dot="waiting" className="flex-none" />
  if (state === "later") return <span data-state-dot="idle" className="flex-none" />
  if (state === "active") return <span data-state-dot="done" className="flex-none" />
  if (state === "checking" || state === "running") return <Spinner className="size-3 flex-none" />
  if (state === "done") return <CheckIcon aria-hidden className="size-3.5 flex-none" />
  return state === "ended" ? null : <XIcon aria-hidden className="size-3.5 flex-none" />
}

/**
 * The agent is stuck on something only the person can do (a login, a code, a system prompt). It says what to do and on
 * which computer, and on a click why and when that is enough. The person does it, skips it or refuses it. The buttons
 * stay where they are while they are at it. Controlled: the state lives in the model.
 */
export function TakeoverCard({
  takeover,
  name = "",
  postpones = true,
  refuses = true,
  away = true,
  onAction,
}: TakeoverCardProps) {
  const { state, command, place } = takeover
  const isAtIt = state === "active" || state === "running"
  const open = state === "waiting" || state === "later" || isAtIt
  const [told, setTold] = useKept(`${name} takeover`, false)
  const there = PLACES[takeover.sticker] ?? "screen"
  const act = (action: TakeoverAction) => () => onAction?.(action)
  return (
    <section data-slot="takeover" data-state={state} aria-label={takeover.task}>
      <Collapsible className="flex items-start gap-3" open={told} onOpenChange={setTold}>
        <Sticker kind={takeover.sticker} size={40} />
        <div className="min-w-0 flex-1">
          <h4 data-fold-row="" className="text-sm font-semibold">
            <CollapsibleTrigger className="flex w-full items-start gap-1 text-left">
              <span className="min-w-0 flex-1">{takeover.task}</span>
              <ChevronDownIcon data-chevron className="h-lh w-4 flex-none text-muted-foreground" />
            </CollapsibleTrigger>
          </h4>
          <div data-slot="takeover-state">
            <StateSign state={state} />
            <span className="truncate">{state === "waiting" ? place : `${labels[state]} · ${place}`}</span>
          </div>
          <CollapsibleContent>
            <div className="flex flex-col gap-0.5 pt-2.5 text-sm text-muted-foreground">
              {takeover.reason && <p>{takeover.reason}</p>}
              {takeover.until && <p>Done when: {takeover.until}</p>}
              {state === "waiting" && takeover.waited && <p>{takeover.waited}</p>}
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>
      {command !== undefined && (
        <div data-slot="takeover-command">
          <code aria-label="Command">{command}</code>
          {(state === "waiting" || state === "later") && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Open the terminal"
              title="Open the terminal"
              onClick={act("take")}
            >
              <SquareTerminalIcon />
            </Button>
          )}
        </div>
      )}
      {takeover.note && <p className="text-sm text-muted-foreground">You said: {takeover.note}</p>}
      {open && (
        <div data-slot="takeover-ways">
          {/* What runs already is ended where it runs. */}
          {state !== "running" && (
            <>
              {refuses && (
                <Button
                  variant="ghost"
                  className="text-muted-foreground"
                  title="It is not to be done, and not in another way either"
                  onClick={act("decline")}
                >
                  Decline
                </Button>
              )}
              <Button
                variant="ghost"
                className="text-muted-foreground"
                title="The agent goes on without it, or finds another way"
                onClick={act("skip")}
              >
                Skip
              </Button>
              {state === "waiting" && postpones && (
                <Button variant="ghost" className="text-muted-foreground" onClick={act("later")}>
                  Later
                </Button>
              )}
            </>
          )}
          {isAtIt ? (
            <Button data-takeover-return variant="outline" className="ml-auto" onClick={act("take")}>
              Back to the {there}
            </Button>
          ) : (
            <Button className="ml-auto" onClick={act(command !== undefined ? "run" : away ? "take" : "done")}>
              {command !== undefined ? "Run" : away ? `Open the ${there}` : "Done"}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
