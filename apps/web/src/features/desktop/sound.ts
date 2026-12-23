import { RATE } from "./sound-queue"
// oxlint-disable-next-line import/default -- Vite gives it one: the address of the built file.
import playerUrl from "./sound-worklet.ts?worker&url"
// oxlint-disable-next-line import/default
import speechUrl from "./speech-worklet.ts?worker&url"
import type { Sound } from "./wire"

const OPUS = { codec: "opus", sampleRate: RATE, numberOfChannels: 2 }
/** Of one packet, in microseconds. */
const PACKET = 20_000

/** Every browser can play PCM, but it needs ten times the network. */
let form: "opus" | "pcm" = "pcm"
if ("AudioDecoder" in globalThis)
  AudioDecoder.isConfigSupported(OPUS).then(
    ({ supported }) => void (supported && (form = "opus")),
    () => {},
  )
/** How this browser takes the sound. */
export const soundForm = () => form

/** An iPhone plays nothing while it is set to silent, unless the page says that the sound is what it is about. */
function sayUse(type: "playback" | "play-and-record"): void {
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = type
}

let output: { context: AudioContext; gain: GainNode } | undefined
/** How loud it is, from 0 to 1, and the id of what it is played on: "" is the one of the system. */
const tuned = { volume: 1, speaker: "" }

type WithSpeaker = { setSinkId?: (id: string) => Promise<void> }
/** Not every browser lets a page choose what it is played on. */
export const canChooseSpeaker = () =>
  "AudioContext" in globalThis && typeof (AudioContext.prototype as WithSpeaker).setSinkId === "function"
/** One that is gone or not allowed changes nothing. */
const playOn = (context: AudioContext) => void (context as WithSpeaker).setSinkId?.(tuned.speaker).catch(() => {})

export function tuneSound(volume: number, speaker: string): void {
  const isOther = speaker !== tuned.speaker
  Object.assign(tuned, { volume, speaker })
  if (!output) return
  // At once it would crackle.
  output.gain.gain.setTargetAtTime(volume, output.context.currentTime, 0.015)
  if (isOther) playOn(output.context)
}

/** A browser lets a page be heard once the person has pressed something: call this while they do. */
export function wakeSound(): { context: AudioContext; gain: GainNode } {
  if (!output) {
    const context = new AudioContext({ latencyHint: "interactive", sampleRate: RATE })
    const gain = new GainNode(context, { gain: tuned.volume })
    gain.connect(context.destination)
    output = { context, gain }
    if (tuned.speaker) playOn(context)
  }
  output.context.resume().catch(() => {})
  return output
}

/** Left and right in turns, as the engine sends it when it is not Opus. */
function pcmOf(data: AudioData): ArrayBuffer {
  const count = data.numberOfFrames
  const pcm = new Int16Array(count * 2)
  const one = new Float32Array(count)
  for (const side of [0, 1]) {
    data.copyTo(one, { planeIndex: Math.min(side, data.numberOfChannels - 1), format: "f32-planar" })
    for (let i = 0; i < count; i++) pcm[i * 2 + side] = Math.max(-1, Math.min(1, one[i]!)) * 0x7fff
  }
  return pcm.buffer
}

export type Player = { play: (sound: Sound) => void; close: () => void }

/** Plays what another computer plays, until it is closed. */
export function openPlayer(): Player {
  sayUse("playback")
  const { context, gain } = wakeSound()
  let node: AudioWorkletNode | undefined
  let decoder: AudioDecoder | undefined
  let closed = false
  let packets = 0
  const feed = (pcm: ArrayBuffer) => node?.port.postMessage(pcm, [pcm])
  context.audioWorklet.addModule(playerUrl).then(
    () => {
      if (closed) return
      node = new AudioWorkletNode(context, "sound", { numberOfInputs: 0, outputChannelCount: [2] })
      node.connect(gain)
    },
    () => {},
  )
  // The page may be opened with the sound on, or a call has ended it.
  const wake = () => void (context.state === "running" || wakeSound())
  const events = ["pointerup", "keydown"] as const
  for (const event of events) addEventListener(event, wake, true)
  return {
    play: ({ pcm, data }) => {
      if (closed) return
      if (pcm) return feed(data.slice().buffer)
      if (!decoder || decoder.state === "closed") {
        decoder = new AudioDecoder({
          output: (heard) => {
            feed(pcmOf(heard))
            heard.close()
          },
          // The next packet gets another one.
          error: () => {},
        })
        decoder.configure(OPUS)
      }
      decoder.decode(new EncodedAudioChunk({ type: "key", timestamp: packets++ * PACKET, data }))
    },
    close: () => {
      closed = true
      for (const event of events) removeEventListener(event, wake, true)
      if (decoder && decoder.state !== "closed") decoder.close()
      node?.port.postMessage(null)
      node?.disconnect()
      context.suspend().catch(() => {})
    },
  }
}

export type AudioDevice = { kind: MediaDeviceKind; id: string; name: string }

/** What there is to hear with and to speak into. A browser tells nothing of them before it lets the page listen. */
export async function listAudioDevices(): Promise<AudioDevice[]> {
  const all = (await navigator.mediaDevices?.enumerateDevices()) ?? []
  return (
    all
      // Chrome has two more, which are one of the others: that is what "" is for.
      .filter(({ deviceId }) => !["", "default", "communications"].includes(deviceId))
      .map(({ kind, deviceId, label }) => ({ kind, id: deviceId, name: label }))
  )
}

/** Asks the person to let the page listen, only for the names. */
export async function askForAudioDevices(): Promise<void> {
  sayUse("play-and-record")
  try {
    const heard = await navigator.mediaDevices.getUserMedia({ audio: true })
    for (const track of heard.getTracks()) track.stop()
  } finally {
    sayUse("playback")
  }
}

/**
 * Hears the person until what it resolves to is called. Fails when they do not allow it. `device`: the id of the
 * microphone. It is another one when that is gone.
 */
export async function openMicrophone(
  device: string,
  hear: (pcm: Uint8Array) => void,
  ended: () => void,
): Promise<() => void> {
  sayUse("play-and-record")
  const heard = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(device && { deviceId: device }),
    },
  })
  // At the rate of the microphone: not every browser brings two together.
  const context = new AudioContext({ latencyHint: "interactive" })
  const stop = () => {
    for (const track of heard.getTracks()) track.stop()
    context.close().catch(() => {})
    sayUse("playback")
  }
  for (const track of heard.getTracks()) track.onended = ended
  try {
    await context.audioWorklet.addModule(speechUrl)
    const node = new AudioWorkletNode(context, "speech", { channelCount: 1, channelCountMode: "explicit" })
    node.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => hear(new Uint8Array(data))
    // It gives nothing to hear, but one that leads nowhere may not run.
    context.createMediaStreamSource(heard).connect(node).connect(context.destination)
    await context.resume()
  } catch (error) {
    stop()
    throw error
  }
  return stop
}
