import { useQuery } from "@tanstack/react-query"
import { toast } from "@veynode/ui"
import { useAtom } from "jotai"
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react"

import {
  askForAudioDevices,
  type AudioDevice,
  canChooseSpeaker,
  openMicrophone,
  openPlayer,
  type Player,
  playOn,
  wakeSound,
} from "../../shell/sound/player"
import { orElse, savedAtom } from "../../shell/use-saved"
import { audioDevicesQuery } from "./queries"
import type { DesktopScreen } from "./screen"
import type { Audio, Sound } from "./wire"

const soundAtom = savedAtom("desktop-sound", orElse<boolean>(false))
/** In percent. */
const volumeAtom = savedAtom("desktop-volume", orElse<number>(100))
/** Their ids. "" is the one the system uses. */
const speakerAtom = savedAtom("desktop-speaker", orElse<string>(""))
const microphoneAtom = savedAtom("desktop-microphone", orElse<string>(""))

/** One of the devices of this computer. */
export type DeviceChoice = {
  all: AudioDevice[]
  /** The id of the one that is used. */
  value: string
  choose: (id: string) => void
}
export type Hearing = {
  on: boolean
  turn: (on: boolean) => void
  volume: number
  setVolume: (percent: number) => void
  /** Missing where the browser does not let a page choose. */
  speaker: DeviceChoice | undefined
}
export type Speaking = { on: boolean; turn: (on: boolean) => void; device: DeviceChoice }

const refused = (error: Error) => {
  if (error.name === "NotAllowedError") toast.error("This browser does not let Veynode use the microphone")
  else toast.error("The microphone does not work", { detail: error.message })
}

/**
 * What the computer plays, here, and what the person says, there. `there`: what that computer can do. What it cannot do
 * is missing. `askForDevices` gets the names of the devices, where the browser does not tell them yet. `onSound` is
 * for what comes from it.
 */
export function useSound({
  screen,
  there,
  active,
}: {
  screen: RefObject<DesktopScreen | undefined>
  there: Audio | undefined
  active: boolean
}): {
  sound: Hearing | undefined
  microphone: Speaking | undefined
  askForDevices: () => void
  onSound: (sound: Sound) => void
} {
  const [wanted, setWanted] = useAtom(soundAtom)
  const [volume, setVolume] = useAtom(volumeAtom)
  const [speaker, setSpeaker] = useAtom(speakerAtom)
  const [input, setInput] = useAtom(microphoneAtom)
  const [speaks, setSpeaks] = useState(false)
  const player = useRef<Player>(undefined)
  const canHear = active && there?.sound === true
  const canSpeak = active && there?.microphone === true
  // It does not go on by itself when the person comes back: they may not think of it any more.
  if (speaks && !canSpeak) setSpeaks(false)

  const { data: devices, refetch } = useQuery({ ...audioDevicesQuery, enabled: canHear || canSpeak })
  const look = useEffectEvent(() => void refetch())
  const looks = canHear || canSpeak
  useEffect(() => {
    if (!looks) return
    const changed = () => look()
    navigator.mediaDevices?.addEventListener("devicechange", changed)
    return () => navigator.mediaDevices?.removeEventListener("devicechange", changed)
  }, [looks])
  const choiceOf = (kind: MediaDeviceKind, id: string, choose: (id: string) => void): DeviceChoice => {
    const all = devices?.filter((device) => device.kind === kind) ?? []
    // One that was unplugged is used again when it is back.
    return { all, value: !devices || all.some((device) => device.id === id) ? id : "", choose }
  }
  const output = choiceOf("audiooutput", speaker, setSpeaker)
  const device = choiceOf("audioinput", input, setInput)

  useEffect(() => playOn(output.value), [output.value])
  useEffect(() => player.current?.setVolume(volume / 100), [volume])

  const plays = canHear && wanted
  const volumeNow = useEffectEvent(() => volume / 100)
  useEffect(() => {
    if (!plays) return
    const one = openPlayer(volumeNow())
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
      device.value,
      (pcm) => screen.current?.speak(pcm),
      () => setSpeaks(false),
    ).then(
      (one) => {
        if (left) return one()
        stop = one
        // Only now does the browser say what they are called.
        look()
      },
      (error: Error) => {
        if (left) return
        setSpeaks(false)
        refused(error)
      },
    )
    return () => {
      left = true
      stop?.()
    }
  }, [opens, device.value, screen])

  const turnSound = (on: boolean) => {
    // Now, while the person presses something.
    if (on) wakeSound()
    if (on && volume === 0) setVolume(100)
    setWanted(on)
  }
  return {
    sound: canHear
      ? {
          on: wanted,
          turn: turnSound,
          volume,
          setVolume: (percent) => {
            setVolume(percent)
            if (wanted || percent === 0) return
            wakeSound()
            setWanted(true)
          },
          speaker: canChooseSpeaker() ? output : undefined,
        }
      : undefined,
    microphone: canSpeak ? { on: speaks, turn: setSpeaks, device } : undefined,
    askForDevices: () => void askForAudioDevices().then(look, refused),
    onSound: (sound) => player.current?.play(sound),
  }
}
