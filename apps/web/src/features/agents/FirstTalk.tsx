import { AgentComposer, AgentTranscript, ChatRoom } from "@veynode/chat"
import { emptyTimeline, extend } from "@veynode/chat/log"
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"

import { node } from "../../data/node"

const whenIdle = (run: () => void) => {
  if (!("requestIdleCallback" in window)) return setTimeout(run, 300)
  return requestIdleCallback(run)
}
const nothing = () => {}

const talk = extend(emptyTimeline, [
  { seq: 1, at: 0, type: "prompt", content: [{ type: "text", text: "Sample" }] },
  {
    seq: 2,
    at: 0,
    type: "update",
    update: {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "## Sample\n\nA **sample** with `code`:\n\n- one\n- two\n\n> three" },
    },
  },
])

/**
 * The first talk of a page takes far longer to draw than the next ones: its fonts come, and a row of each kind is
 * drawn to know how high they are. So one is drawn out of sight as soon as there is nothing else to do, and the
 * first press on a session finds that done. In two steps, so that a press meanwhile waits less: those rows, then
 * messages and the composer. It is gone when its fonts are there.
 */
export function FirstTalk() {
  const [step, setStep] = useState<"waits" | "rows" | "talk" | "done">("waits")
  useEffect(() => {
    let current = true
    const go = (to: typeof step) => current && setStep(to)
    whenIdle(() => {
      go("rows")
      whenIdle(() => {
        go("talk")
        whenIdle(() => void document.fonts.ready.then(() => go("done")))
      })
    })
    return () => {
      current = false
    }
  }, [])
  if (step === "waits" || step === "done") return null
  const composer = step === "talk" && (
    <AgentComposer agent="" state={node.session("").state} onSend={() => Promise.resolve()} onConfigure={nothing} />
  )
  // As wide as a page: on a phone the window, on a wide screen as wide as a talk gets.
  return createPortal(
    <div className="invisible fixed inset-0 flex" aria-hidden="true" inert>
      <ChatRoom composer={composer}>
        <AgentTranscript key={step} timeline={step === "talk" ? talk : emptyTimeline} cwd="" onAnswer={nothing} />
      </ChatRoom>
    </div>,
    document.body,
  )
}
