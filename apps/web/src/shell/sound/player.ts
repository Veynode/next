import { RATE } from "./queue"
// oxlint-disable-next-line import/default -- Vite gives it one: the address of the built file.
import playerUrl from "./player-worklet.ts?worker&url"
// oxlint-disable-next-line import/default
import speechUrl from "./speech-worklet.ts?worker&url"

/** 20 ms: an Opus packet, or PCM of 48 kHz, stereo, 16 bit. */
export type Sound = { pcm: boolean; data: Uint8Array }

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

/** A page needs https for it, or it is on this computer. */
export const canPlay = () => "AudioWorkletNode" in globalThis

let players = 0
let microphones = 0
/**
 * An iPhone plays nothing while it is set to silent, unless the page says that the sound is what it is about. That ends
 * what another app plays: so it is said only while there is something to hear.
 */
function sayUse(idle: "auto" | "ambient" = "auto"): void {
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = microphones > 0 ? "play-and-record" : players > 0 ? "playback" : idle
}

let output: AudioContext | undefined
/** Whether the browser has let it be heard. An iPhone does not for the end of a scroll, and wants the next press. */
let isAwake = false
/** The id of what it is played on: "" is the one of the system. */
let speaker = ""

type WithSpeaker = { setSinkId?: (id: string) => Promise<void> }
/** Not every browser lets a page choose what it is played on. */
export const canChooseSpeaker = () =>
  "AudioContext" in globalThis && typeof (AudioContext.prototype as WithSpeaker).setSinkId === "function"
/** One that is gone or not allowed changes nothing. */
const play = (context: AudioContext) => void (context as WithSpeaker).setSinkId?.(speaker).catch(() => {})

export function playOn(id: string): void {
  if (id === speaker) return
  speaker = id
  if (output) play(output)
}

/** A browser lets a page be heard once the person has pressed something: call this while they do. */
export function wakeSound(): AudioContext {
  if (!output) {
    output = new AudioContext({ latencyHint: "interactive", sampleRate: RATE })
    if (speaker) play(output)
  }
  output.resume().then(
    () => (isAwake = true),
    () => {},
  )
  return output
}

/** The same for what may be heard later by itself: until then nothing is played, and what another app plays goes on. */
export function readySound(): void {
  if (isAwake) return
  sayUse("ambient")
  const context = wakeSound()
  context.resume().then(
    () => {
      if (players > 0) return
      context.suspend().catch(() => {})
      sayUse()
    },
    () => {},
  )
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

export type Player = {
  play: (sound: Sound) => void
  /** From 0 to 1. */
  setVolume: (volume: number) => void
  close: () => void
}

/** Plays what another computer plays, or a page there, until it is closed. */
export function openPlayer(volume = 1): Player {
  players++
  sayUse()
  const context = wakeSound()
  const gain = new GainNode(context, { gain: volume })
  gain.connect(context.destination)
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
    // At once it would crackle.
    setVolume: (volume) => void gain.gain.setTargetAtTime(volume, context.currentTime, 0.015),
    close: () => {
      if (closed) return
      closed = true
      players--
      for (const event of events) removeEventListener(event, wake, true)
      if (decoder && decoder.state !== "closed") decoder.close()
      node?.port.postMessage(null)
      node?.disconnect()
      gain.disconnect()
      if (players > 0) return
      sayUse()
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

/** Asks the person to let the page listen, only for the names. `video`: and to let it see them, in the same question. */
export async function askForAudioDevices(video?: MediaTrackConstraints): Promise<void> {
  microphones++
  sayUse()
  try {
    const heard = await navigator.mediaDevices.getUserMedia({ audio: true, ...(video && { video }) })
    for (const track of heard.getTracks()) track.stop()
  } finally {
    microphones--
    sayUse()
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
  let heard: MediaStream | undefined
  let context: AudioContext | undefined
  let isOpen = true
  const stop = () => {
    if (!isOpen) return
    isOpen = false
    for (const track of heard?.getTracks() ?? []) track.stop()
    context?.close().catch(() => {})
    microphones--
    sayUse()
  }
  microphones++
  sayUse()
  try {
    heard = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(device && { deviceId: device }),
      },
    })
    for (const track of heard.getTracks()) track.onended = ended
    // At the rate of the microphone: not every browser brings two together.
    context = new AudioContext({ latencyHint: "interactive" })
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
