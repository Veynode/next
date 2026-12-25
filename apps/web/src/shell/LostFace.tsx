import { BotFace, type FaceLook, type Mood } from "@veynode/ui"

/** Who is there when a page is not. */
const LOOK: FaceLook = { seed: "lost", tone: "yellow", head: "soft", accessory: "antenna" }

/** How it is drawn is a large file, and hardly anybody ever sees it: so this one is not in the first script. */
export function LostFace({ mood, size }: { mood: Mood; size: number }) {
  return <BotFace look={LOOK} mood={mood} size={size} />
}
