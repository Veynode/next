import { agentMark, type Fade } from "@veynode/protocol/agent-marks"
import { ROW_MARK, Sticker } from "@veynode/ui"
import { BotIcon } from "lucide-react"
import { Fragment, useId } from "react"

import { useAgentMark } from "../data/node"

/** An agent's own mark, by its id; without an agent it is a terminal's. */
export function AgentIcon({ agent, size = 18 }: { agent: string | undefined; size?: number | "row" }) {
  const id = useId()
  const shapes = agentMark(agent)
  if (!shapes) return <AddedAgentIcon agent={agent} size={size} />
  const side = size === "row" ? ROW_MARK : size
  return (
    // As a style, or a button's rule for its icons sets the size.
    <svg viewBox="0 0 24 24" style={{ width: side, height: side }} className="flex-none" aria-hidden>
      {shapes.map(({ path, paint = "currentColor" }, i) => (
        <Fragment key={i}>
          {typeof paint !== "string" && <Gradient id={`${id}${i}`} fade={paint} />}
          <path fill={typeof paint === "string" ? paint : `url(#${id}${i})`} fillRule="evenodd" d={path} />
        </Fragment>
      ))}
    </svg>
  )
}

function Gradient({ id, fade: { from, to, stops } }: { id: string; fade: Fade }) {
  return (
    <defs>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]}>
        {stops.map(({ at, color, opacity }) => (
          <stop key={at} offset={at} stopColor={color} stopOpacity={opacity} />
        ))}
      </linearGradient>
    </defs>
  )
}

function AddedAgentIcon({ agent, size }: { agent: string | undefined; size: number | "row" }) {
  const icon = useAgentMark(agent)
  if (agent === undefined) return <Sticker kind="terminal" size={size} />
  return <AgentMark icon={icon} size={size === "row" ? ROW_MARK : size} />
}

/** The mark an agent brings, in the colour of the text, or that of any. As a mask it is only a shape: nothing in it runs. */
export function AgentMark({ icon, size }: { icon: string | undefined; size: number }) {
  if (icon === undefined) return <BotIcon aria-hidden className="flex-none" style={{ width: size, height: size }} />
  const mask = `url("${icon}") center / contain no-repeat`
  return (
    <span aria-hidden className="flex-none bg-current" style={{ width: size, height: size, mask, WebkitMask: mask }} />
  )
}
