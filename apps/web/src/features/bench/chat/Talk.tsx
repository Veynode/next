import { AgentTranscript, type AgentTranscriptProps } from "@veynode/chat"
import { usePage } from "@veynode/navigation/react"
import type { FileLink } from "@veynode/protocol"
import { lacksMath, useMathWait } from "@veynode/ui/markdown"
import { useEffect, useState } from "react"

import { followLinks } from "../follow-links"
import { TalkSkeleton } from "./TalkSkeleton"

/** One was drawn since the browser's page was loaded: the next ones are there within a frame or two. */
let drawnBefore = false

/** A chat that was just started moves into its page, which has to be whole for that (agents/start-transition.ts). */
const isStarting = () => "starting" in document.documentElement.dataset

/** Once there is a frame with what is on the page now. What comes after it no longer holds it up. */
function afterFrame(then: () => void): () => void {
  let after = 0
  const frame = requestAnimationFrame(() => {
    after = window.setTimeout(then)
  })
  return () => {
    cancelAnimationFrame(frame)
    clearTimeout(after)
  }
}

const answersOf = ({ items }: AgentTranscriptProps["timeline"]) =>
  items.flatMap((item) => (item.kind === "text" ? [item.text] : []))

/**
 * The transcript of a session. The first one takes a while to draw, so the page is shown before it, with a skeleton
 * in its place; so is any other whose log is not here yet. One that comes as the page is about to slide in lets it set
 * off first: from then on the browser moves the page by itself, whatever is drawn. The first with a formula in it waits
 * for what draws those.
 */
export function Talk({
  readable,
  onFile,
  ...transcript
}: AgentTranscriptProps & {
  /** Its timeline is here. */
  readable: boolean
  /** A link to a file was pressed. */
  onFile: (file: FileLink) => void
}) {
  const [painted, setPainted] = useState(() => drawnBefore || isStarting())
  const { active } = usePage()
  /** The page has set off. One that is still built out of sight, while its link is pressed, does not wait for that. */
  const [off, setOff] = useState(false)
  const { timeline } = transcript
  const [begun, setBegun] = useState(() => readable && painted && !lacksMath(answersOf(timeline)))
  const waitsForMath = useMathWait(!begun && readable && lacksMath(answersOf(timeline)))
  if (!begun && readable && painted && (off || !active) && !waitsForMath) setBegun(true)
  const drawn = readable && begun
  const [waited] = useState(!drawn)
  useEffect(() => {
    if (drawn) drawnBefore = true
  }, [drawn])
  useEffect(() => (painted ? undefined : afterFrame(() => setPainted(true))), [painted])
  useEffect(() => (active ? afterFrame(() => setOff(true)) : undefined), [active])
  if (!drawn) return <TalkSkeleton />
  return (
    <div
      className={`flex min-h-0 flex-1 flex-col ${waited ? "transition-opacity duration-(--dur-tint) starting:opacity-0" : ""}`}
      {...followLinks(onFile)}
    >
      <AgentTranscript {...transcript} />
    </div>
  )
}
