import type { DesktopPicture, DesktopShown, DesktopWindow } from "@veynode/protocol"

import type { DesktopEnd, DesktopStore } from "../../data/desktop"
import { canDecode, playerOn } from "../../shell/frames"
import { soundForm } from "../../shell/sound/player"
import { ackOf, type Audio, type Cursor, type Input, inputOf, maskOf, readMessage, type Sound, speechOf } from "./wire"

export type DesktopScreen = {
  send: (input: Input) => void
  /** Whether its sound is to come. At first it does not. */
  listen: (on: boolean) => void
  speak: (pcm: Uint8Array) => void
  /** Puts this into its clipboard, or gives the text that is there. */
  clipboard: (text?: string) => Promise<string>
  /** What is on it now. */
  copy: () => Promise<Blob | undefined>
  windows: () => Promise<DesktopWindow[]>
  /** One of its windows by itself. */
  capture: (window: string) => Promise<DesktopPicture>
  close: () => void
}

type Handlers = {
  /** The first picture is there, or the first one after a pause. */
  shown: () => void
  /** It has ended by itself, and goes on in a moment. */
  paused: () => void
  cursor: (cursor: Cursor) => void
  opened: (there: DesktopShown) => void
  /** What it can do with sound, each time that changes. */
  audio: (audio: Audio) => void
  sound: (sound: Sound) => void
  /** It is over, and not because this page has closed it. */
  closed: (end: DesktopEnd) => void
}

/**
 * Draws the screen of a node's computer, or this display of it. With `control` it takes what the person does there.
 * `comesBack`: it does so by itself, and not in place of another page.
 */
export function openScreen(
  desktop: DesktopStore,
  canvas: HTMLCanvasElement,
  { control, comesBack, display }: { control: boolean; comesBack: boolean; display: string | undefined },
  on: Handlers,
): DesktopScreen {
  let over = false
  let listens = false
  /** The connection, as the sound numbers it. */
  let audio: number | undefined
  let spoken = 0

  const stop = () => {
    over = true
    player.close()
    link.close()
  }
  const fail = (error: string) => {
    if (over) return
    stop()
    on.closed({ error })
  }
  const player = playerOn(canvas, {
    decoded: (generation, sequence, waited) => link.send(ackOf(generation, sequence, waited)),
    shown: () => {
      link.shown()
      on.shown()
    },
    failed: fail,
  })

  const mask = () => void (audio !== undefined && !over && link.send(maskOf(audio, listens)))

  const link = desktop.open(
    { control, comesBack, sound: soundForm(), display },
    {
      opened: on.opened,
      paused: () => {
        audio = undefined
        player.restart()
        on.paused()
      },
      hear: (bytes) => {
        if (over) return
        const message = readMessage(bytes)
        if (message?.type === "cursor") on.cursor(message)
        if (message?.type === "sound" && listens) on.sound(message)
        if (message?.type === "audio") {
          const isFirst = audio === undefined
          audio = message.generation
          if (isFirst) mask()
          on.audio(message)
        }
        if (message?.type !== "frame") return
        try {
          player.play(message)
        } catch (error) {
          fail(error instanceof Error ? error.message : "The screen cannot be shown")
        }
      },
      closed: (end) => {
        over = true
        player.close()
        on.closed(end)
      },
    },
  )
  if (!canDecode()) {
    const error = isSecureContext ? "This browser cannot show a desktop" : "A desktop needs a page with https"
    queueMicrotask(() => fail(error))
  }
  return {
    // Until the first picture there is nothing to point at.
    send: (input) => void (control && player.generation && !over && link.send(inputOf(input, player.generation))),
    listen: (on) => {
      listens = on
      mask()
    },
    speak: (pcm) => void (control && audio !== undefined && !over && link.send(speechOf(audio, ++spoken, pcm))),
    clipboard: link.clipboard,
    copy: player.copy,
    windows: link.windows,
    capture: link.capture,
    close: () => void (over || stop()),
  }
}
