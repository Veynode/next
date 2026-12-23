import type { DesktopPicture, DesktopShown, DesktopWindow, ScreenWindow } from "@veynode/protocol"

import type { DesktopStore } from "../../data/desktop"
import { painterOn } from "./painter"
import { soundForm } from "./sound"
import {
  ackOf,
  type Audio,
  codecOf,
  type Cursor,
  type Frame,
  type Input,
  inputOf,
  maskOf,
  readMessage,
  type Sound,
  speechOf,
} from "./wire"

export type DesktopScreen = {
  send: (input: Input) => void
  /** Gives the window in front this shape. Null: all windows as they were. */
  fit: (size: { width: number; height: number } | null) => void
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
  /** The first picture is there. */
  shown: () => void
  cursor: (cursor: Cursor) => void
  opened: (there: DesktopShown) => void
  /** What it can do with sound, each time that changes. */
  audio: (audio: Audio) => void
  sound: (sound: Sound) => void
  window: (window: ScreenWindow | null) => void
  /** It has ended by itself. */
  closed: (end: { taken: true } | { error: string }) => void
}

/**
 * Draws the screen of a node's computer, or this display of it. With `control` it takes what the person does there.
 */
export function openScreen(
  desktop: DesktopStore,
  canvas: HTMLCanvasElement,
  { control, display }: { control: boolean; display: string | undefined },
  on: Handlers,
): DesktopScreen {
  const painter = painterOn(canvas)
  let decoder: VideoDecoder | undefined
  let generation = 0
  let decoded = 0
  let shown = false
  let over = false
  let listens = false
  /** The connection, as the sound numbers it. */
  let audio: number | undefined
  let spoken = 0
  /** On their way through the decoder, by the time they are given there. */
  const waiting = new Map<number, { sequence: number; at: number }>()

  /** The newest one, until the browser draws its next frame: those that came before it would not be seen. */
  let next: VideoFrame | undefined
  let painting = 0

  const stop = () => {
    over = true
    cancelAnimationFrame(painting)
    next?.close()
    next = undefined
    if (decoder && decoder.state !== "closed") decoder.close()
    painter.close()
    link.close()
  }
  const end = (how: { taken: true } | { error: string }) => {
    if (over) return
    stop()
    on.closed(how)
  }
  const paint = () => {
    painting = 0
    const picture = next
    next = undefined
    if (!picture) return
    painter.paint(picture)
    if (!shown) on.shown()
    shown = true
  }
  const take = (picture: VideoFrame) => {
    const own = waiting.get(picture.timestamp)
    waiting.delete(picture.timestamp)
    if (!own || over) return picture.close()
    link.send(ackOf(generation, own.sequence, performance.now() - own.at))
    next?.close()
    next = picture
    painting ||= requestAnimationFrame(paint)
  }
  const decode = (frame: Frame) => {
    if (frame.generation !== generation) {
      const codec = frame.key ? codecOf(frame.data) : undefined
      if (!codec) return end({ error: "The screen came in a form this browser cannot show" })
      if (decoder && decoder.state !== "closed") decoder.close()
      waiting.clear()
      generation = frame.generation
      decoder = new VideoDecoder({ output: take, error: ({ message }) => end({ error: message }) })
      decoder.configure({ codec, optimizeForLatency: true })
    }
    const timestamp = ++decoded
    waiting.set(timestamp, { sequence: frame.sequence, at: performance.now() })
    decoder?.decode(new EncodedVideoChunk({ type: frame.key ? "key" : "delta", timestamp, data: frame.data }))
  }

  const mask = () => void (audio !== undefined && !over && link.send(maskOf(audio, listens)))

  const link = desktop.open(
    { control, sound: soundForm(), display },
    {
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
          decode(message)
        } catch (error) {
          end({ error: error instanceof Error ? error.message : "The screen cannot be shown" })
        }
      },
      window: (window) => void (over || on.window(window)),
      closed: (taken) => end(taken ? { taken } : { error: "The screen is not shared any more" }),
    },
  )
  link.opened.then(
    (answer) => void (over || on.opened(answer ?? { fits: false })),
    (error: Error) => end({ error: error.message }),
  )
  if (!("VideoDecoder" in globalThis)) {
    // Browsers have it on a page only that nobody on the way can change.
    const error = isSecureContext ? "This browser cannot show a desktop" : "A desktop needs a page with https"
    queueMicrotask(() => end({ error }))
  }
  return {
    // Until the first picture there is nothing to point at.
    send: (input) => void (control && generation && !over && link.send(inputOf(input, generation))),
    fit: (size) => void (over || link.fit(size).catch(() => {})),
    listen: (on) => {
      listens = on
      mask()
    },
    speak: (pcm) => void (control && audio !== undefined && !over && link.send(speechOf(audio, ++spoken, pcm))),
    clipboard: link.clipboard,
    copy: painter.copy,
    windows: link.windows,
    capture: link.capture,
    close: () => void (over || stop()),
  }
}
