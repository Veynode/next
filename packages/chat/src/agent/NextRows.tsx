import type { Goal, Wake } from "@veynode/protocol"
import { atTimeOf, Button, Sticker } from "@veynode/ui"
import { TargetIcon } from "lucide-react"
import { useState } from "react"

import { spent } from "../parts/Elapsed"

export type GoalAction = "pause" | "resume" | "clear"
/** Undefined: nobody can now. */
export type OnGoal = ((action: GoalAction) => Promise<void>) | undefined

const STANDS = { active: "Goal", paused: "Goal on hold", blocked: "Goal is stuck", limited: "Goal reached its limit" }

/** The first of them, for one line: `Goal: all tests pass`. */
export const goalInWords = ({ status, objective }: Goal): string => `${STANDS[status]}: ${objective}`
export const wakeInWords = ({ at }: Wake): string => `Goes on ${atTimeOf(at)}`

const rowLook = "flex gap-2.5 px-2.5 py-2 text-sm max-md:px-6 max-md:text-base"
const quiet = "text-muted-foreground tabular-nums max-md:text-sm"

/** What the agent works towards, all of it, and what the person can do with that. */
export function GoalRow({ goal, onGoal }: { goal: Goal; onGoal: OnGoal }) {
  const { objective, status, canPause, seconds, tokens } = goal
  const [asked, setAsked] = useState<GoalAction>()
  const does = (action: GoalAction, name: string) => (
    <Button
      variant="secondary"
      size="sm"
      disabled={asked !== undefined}
      onClick={() => {
        setAsked(action)
        void onGoal?.(action).finally(() => setAsked(undefined))
      }}
    >
      {name}
    </Button>
  )
  const line = [
    STANDS[status],
    ...(seconds ? [spent(seconds)] : []),
    ...(tokens ? [`${tokens.toLocaleString("en-US")} tokens`] : []),
  ]
  return (
    <div className={rowLook}>
      <TargetIcon className="mx-0.5 size-5 flex-none text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-6 whitespace-pre-line wrap-anywhere">{objective}</p>
        <p className={quiet}>{line.join(" · ")}</p>
        {onGoal && (
          <div className="mt-2 flex gap-1.5">
            {canPause && (status === "active" ? does("pause", "Pause") : does("resume", "Go on"))}
            {does("clear", "Clear goal")}
          </div>
        )}
      </div>
    </div>
  )
}

/** When the agent goes on by itself, and for what. */
export function WakeRow({ wake }: { wake: Wake }) {
  return (
    <div className={rowLook}>
      <Sticker kind="hourglass" size={24} flat={false} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 wrap-anywhere">{wake.what || "Goes on with its work"}</p>
        <p className={quiet}>
          {wakeInWords(wake)}
          {wake.repeats && " · Repeats"}
        </p>
      </div>
    </div>
  )
}
