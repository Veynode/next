import { tabOf } from "@veynode/protocol"
import { atom, useAtomValue } from "jotai"
import { useEffect } from "react"

import { canPlay, openPlayer, type Player, readySound, soundForm } from "../../../shell/sound/player"
import type { LivePage } from "./page"

/** The tabs of which the person wants to hear nothing, as long as the app is open. */
export const mutedAtom = atom<Record<string, boolean>>({})

/** What another app plays here goes on once a page has been silent for so long. */
const QUIET_MS = 5_000

/** Lets the person hear the page of a tab, while it is seen here: a small window it has opened is as silent as the tab. */
export function usePageSound(page: LivePage, tabId: string, isHere: boolean, watches: boolean): void {
  const isMuted = useAtomValue(mutedAtom)[tabOf(tabId)] === true
  useEffect(() => {
    if (isHere) page.mute(isMuted)
  }, [page, isHere, isMuted])

  const hears = !isHere && watches && !isMuted && canPlay()
  useEffect(() => {
    if (!hears) return
    let player: Player | undefined
    let quiet: ReturnType<typeof setTimeout> | undefined
    const end = () => {
      player?.close()
      player = undefined
    }
    page.onSound = (sound) => {
      player ??= openPlayer()
      player.play(sound)
      clearTimeout(quiet)
      quiet = setTimeout(end, QUIET_MS)
    }
    page.listen(soundForm())
    // What the person presses in the page may be what makes it play, a moment later.
    const events = ["pointerup", "keydown"] as const
    for (const event of events) addEventListener(event, readySound, true)
    return () => {
      for (const event of events) removeEventListener(event, readySound, true)
      clearTimeout(quiet)
      page.onSound = undefined
      page.listen(undefined)
      end()
    }
  }, [page, hears])
}
