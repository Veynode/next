import { toast } from "@veynode/ui"
import { useAtom } from "jotai"
import { type RefObject, useEffect, useRef, useState } from "react"

import { orElse, savedAtom } from "../../shell/use-saved"
import type { DesktopScreen } from "./screen"
import { openMicrophone, openPlayer, type Player, wakeSound } from "./sound"
import type { Audio, Sound } from "./wire"

const soundAtom = savedAtom("desktop-sound", orElse<boolean>(false))

type Switch = { on: boolean; toggle: () => void }

/**
 * What the computer plays, here, and what the person says, there. `there`: what that computer can do. A switch is
 * missing where it cannot. `onSound` is for what comes from it.
 */
export function useSound({
  screen,
  there,
  active,
}: {
  screen: RefObject<DesktopScreen | undefined>
  there: Audio | undefined
  active: boolean
}): { sound: Switch | undefined; microphone: Switch | undefined; onSound: (sound: Sound) => void } {
  const [wanted, setWanted] = useAtom(soundAtom)
  const [speaks, setSpeaks] = useState(false)
  const player = useRef<Player>(undefined)
  const canHear = active && there?.sound === true
  const canSpeak = active && there?.microphone === true
  // It does not go on by itself when the person comes back: they may not think of it any more.
  if (speaks && !canSpeak) setSpeaks(false)

  const plays = canHear && wanted
  useEffect(() => {
    if (!plays) return
    const one = openPlayer()
    const from = screen.current
    player.current = one
    from?.listen(true)
    return () => {
      player.current = undefined
      from?.listen(false)
      one.close()
    }
  }, [plays, screen])

  const opens = canSpeak && speaks
  useEffect(() => {
    if (!opens) return
    let left = false
    let stop: (() => void) | undefined
    openMicrophone(
      (pcm) => screen.current?.speak(pcm),
      () => setSpeaks(false),
    ).then(
      (one) => {
        if (left) one()
        else stop = one
      },
      (error: Error) => {
        if (left) return
        setSpeaks(false)
        if (error.name === "NotAllowedError") toast.error("This browser does not let Veynode use the microphone")
        else toast.error("The microphone does not work", { detail: error.message })
      },
    )
    return () => {
      left = true
      stop?.()
    }
  }, [opens, screen])

  return {
    sound: canHear
      ? {
          on: wanted,
          toggle: () => {
            if (!wanted) wakeSound()
            setWanted(!wanted)
          },
        }
      : undefined,
    microphone: canSpeak ? { on: speaks, toggle: () => setSpeaks(!speaks) } : undefined,
    onSound: (sound) => player.current?.play(sound),
  }
}
