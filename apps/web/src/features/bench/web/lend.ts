import type { WebDevice } from "@veynode/protocol"

/**
 * What a page says when it wants the microphone or the camera of who watches it (`want`, 0: it has them from who watched
 * it before), when its own browser has given it one (`has`), and once it has no use for one any more (`over`).
 */
export type Wanted =
  | { want: number; devices: WebDevice[]; camera: MediaTrackConstraints }
  | { has: WebDevice }
  | { over: WebDevice }

/** What the page asks with. It is answered by what stands under `LENT`. */
export const WANT = "veynodeWant"

/** What stands under `LENT` in a page. */
export type Lent = {
  /** Somebody watches it from now on. */
  begin: () => void
  /** Nobody does any more: what was lent is silent. After a while it is as if it was unplugged. */
  leave: () => void
  /** Whether it gets what it wanted. `lasts`: that is so for as long as the page is there. */
  answer: (want: number, allowed: boolean, lasts: boolean) => void
  /** PCM of 48 kHz, mono, 16 bit, in base64. */
  hear: (pcm: string) => void
  /** A frame of VP8, in base64. */
  see: (frame: string, isKey: boolean) => void
  /** `isTakenBack`: the person says so, and is asked again the next time. */
  end: (device: WebDevice, isTakenBack: boolean) => void
}

type Generator = MediaStreamTrack & { writable: WritableStream<AudioData | VideoFrame> }
/** Chrome has it, and TypeScript not yet. */
declare const MediaStreamTrackGenerator: new (of: { kind: "audio" | "video" }) => Generator

/**
 * Runs in the page itself, as in-page.ts, before anything of its own: a page that is watched from elsewhere gets the
 * microphone and the camera that are there, and not those of its computer.
 */
export function lend(wantName: string, lentName: string): void {
  const world = globalThis as unknown as Record<string, unknown>
  const tell = world[wantName] as (text: string) => void
  // It is not for the page itself. Who comes to watch brings another one along, and the first goes on for them all.
  delete world[wantName]
  // Only a page that no one on the way can change has any of it.
  if (!("mediaDevices" in navigator)) return
  const known = world[lentName] as Lent | undefined
  if (known) return known.begin()

  const DEVICES = ["microphone", "camera"] as const
  const RATE = 48_000
  const AWAY_MS = 60_000
  const NAMES = { microphone: "Microphone", camera: "Camera" }
  const idOf = (device: WebDevice) => `veynode-${device}`
  const say = (told: Wanted) => tell(JSON.stringify(told))

  /** What the page writes into to have a track, and that track with all that were made of it. */
  type One = { writer: WritableStreamDefaultWriter<AudioData | VideoFrame>; tracks: Set<MediaStreamTrack> }
  const lent: Record<WebDevice, Set<One>> = { microphone: new Set(), camera: new Set() }
  const states: Record<WebDevice, PermissionState> = { microphone: "prompt", camera: "prompt" }
  const waiting = new Map<number, { wanted: Wanted; devices: WebDevice[]; settle: (allowed: boolean) => void }>()
  let isWatched = true
  let away: ReturnType<typeof setTimeout> | undefined
  let count = 0
  let camera: MediaTrackConstraints = {}
  let decoder: VideoDecoder | undefined
  let size = { width: 1280, height: 720 }

  /** Whether the page still has a use for a device. It stops its tracks one by one, and says nothing of that. */
  const look = (device: WebDevice) => {
    for (const one of lent[device]) {
      if ([...one.tracks].some(({ readyState }) => readyState === "live")) continue
      lent[device].delete(one)
      one.writer.close().catch(() => {})
    }
    if (lent[device].size > 0) return false
    if (device === "camera") {
      if (decoder?.state === "configured") decoder.close()
      decoder = undefined
    }
    return true
  }
  /** A page that asks again before it stops what it has goes on with the same. */
  const giveBack = (device: WebDevice) => {
    const isWanted = [...waiting.values()].some(({ devices }) => devices.includes(device))
    if (look(device) && !isWanted && isWatched) say({ over: device })
  }
  const settingsOf = (device: WebDevice): MediaTrackSettings => ({
    ...{ deviceId: idOf(device), groupId: "" },
    ...(device === "microphone"
      ? { sampleRate: RATE, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      : { ...size, frameRate: 30, aspectRatio: size.width / size.height }),
  })
  /** A track with the name and the ways of a real one. */
  const dress = (track: MediaStreamTrack, device: WebDevice, one: One): MediaStreamTrack => {
    one.tracks.add(track)
    const { stop, clone } = track
    return Object.defineProperties(track, {
      label: { value: NAMES[device] },
      getSettings: { value: () => settingsOf(device) },
      applyConstraints: { value: () => Promise.resolve() },
      clone: { value: () => dress(clone.call(track), device, one) },
      stop: {
        value: () => {
          stop.call(track)
          giveBack(device)
        },
      },
    })
  }
  const make = (device: WebDevice): MediaStreamTrack => {
    const generator = new MediaStreamTrackGenerator({ kind: device === "microphone" ? "audio" : "video" })
    const one: One = { writer: generator.writable.getWriter(), tracks: new Set() }
    lent[device].add(one)
    return dress(generator, device, one)
  }
  const write = (device: WebDevice, data: AudioData | VideoFrame) => {
    for (const { writer } of lent[device]) writer.write(data.clone()).catch(() => {})
    data.close()
  }
  const bytesOf = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))

  const end = (device: WebDevice, isTakenBack = false) => {
    if (isTakenBack) states[device] = "prompt"
    const tracks = [...lent[device]].flatMap((one) => [...one.tracks]).filter(({ readyState }) => readyState === "live")
    for (const track of tracks) MediaStreamTrack.prototype.stop.call(track)
    look(device)
    // It ends without the page having stopped it, and the page is to hear of that.
    for (const track of tracks) track.dispatchEvent(new Event("ended"))
  }

  // The browser's own copies the tracks past the `clone` of each.
  MediaStream.prototype.clone = function (this: MediaStream) {
    return new MediaStream(this.getTracks().map((track) => track.clone()))
  }

  const refused = () => new DOMException("Permission denied", "NotAllowedError")
  const { getUserMedia, enumerateDevices } = MediaDevices.prototype
  MediaDevices.prototype.getUserMedia = function (this: MediaDevices, wanted?: MediaStreamConstraints) {
    const devices: WebDevice[] = [
      ...(wanted?.audio ? (["microphone"] as const) : []),
      ...(wanted?.video ? (["camera"] as const) : []),
    ]
    // The browser knows best what is wrong with it, and what to do when nobody watches.
    if (!isWatched || devices.length === 0) return getUserMedia.call(this, wanted)
    const policy = (document as { featurePolicy?: { allowsFeature: (name: string) => boolean } }).featurePolicy
    if (devices.some((device) => states[device] === "denied" || policy?.allowsFeature(device) === false))
      return Promise.reject(refused())
    if (devices.includes("camera")) camera = typeof wanted?.video === "object" ? wanted.video : {}
    return new Promise((resolve, reject) => {
      const want = ++count
      const said: Wanted = { want, devices, camera }
      const settle = (allowed: boolean) => (allowed ? resolve(new MediaStream(devices.map(make))) : reject(refused()))
      waiting.set(want, { wanted: said, devices, settle })
      say(said)
    })
  }
  MediaDevices.prototype.enumerateDevices = async function (this: MediaDevices) {
    const all = await enumerateDevices.call(this)
    if (!isWatched) return all
    const own = DEVICES.map((device) => {
      // As every browser does, it says no more before the site was allowed one.
      const isKnown = states[device] === "granted"
      const about = {
        ...{ deviceId: isKnown ? idOf(device) : "", groupId: "", label: isKnown ? NAMES[device] : "" },
        kind: device === "microphone" ? ("audioinput" as const) : ("videoinput" as const),
      }
      return { ...about, toJSON: () => about }
    })
    return [...own, ...all.filter(({ kind }) => kind === "audiooutput")]
  }
  const { query } = Permissions.prototype
  Permissions.prototype.query = async function (this: Permissions, what: PermissionDescriptor) {
    const status = await query.call(this, what)
    const name = what.name as string
    if (name === "microphone" || name === "camera")
      Object.defineProperty(status, "state", { value: isWatched ? states[name] : status.state })
    return status
  }

  const handle: Lent = {
    begin: () => {
      clearTimeout(away)
      isWatched = true
      const devices = DEVICES.filter((device) => lent[device].size > 0)
      if (devices.length > 0) say({ want: 0, devices, camera })
      for (const { wanted } of waiting.values()) say(wanted)
    },
    leave: () => {
      clearTimeout(away)
      away = setTimeout(() => {
        isWatched = false
        for (const device of DEVICES) end(device)
        for (const { settle } of waiting.values()) settle(false)
        waiting.clear()
      }, AWAY_MS)
    },
    answer: (want, allowed, lasts) => {
      if (want === 0 && !allowed) for (const device of DEVICES) end(device)
      const one = waiting.get(want)
      waiting.delete(want)
      if (one && lasts) for (const device of one.devices) states[device] = allowed ? "granted" : "denied"
      one?.settle(allowed)
      // It may have hung up meanwhile, and then they were opened for nobody.
      for (const device of DEVICES) giveBack(device)
    },
    hear: (pcm) => {
      const data = bytesOf(pcm)
      const [numberOfFrames, timestamp] = [data.length / 2, performance.now() * 1000]
      write(
        "microphone",
        new AudioData({ format: "s16", sampleRate: RATE, numberOfFrames, numberOfChannels: 1, timestamp, data }),
      )
    },
    see: (frame, isKey) => {
      if (decoder?.state !== "configured") {
        if (!isKey || lent.camera.size === 0) return
        const output = (picture: VideoFrame) => {
          size = { width: picture.displayWidth, height: picture.displayHeight }
          write("camera", picture)
        }
        // With the next frame that says all by itself it goes on.
        decoder = new VideoDecoder({ output, error: () => {} })
        decoder.configure({ codec: "vp8", optimizeForLatency: true })
      }
      const timestamp = performance.now() * 1000
      decoder.decode(new EncodedVideoChunk({ type: isKey ? "key" : "delta", timestamp, data: bytesOf(frame) }))
    },
    end,
  }
  Object.defineProperty(world, lentName, { value: handle })
}

/**
 * Runs in a page of this window, which gets them from its own browser: it only tells which of them it has, and gives
 * them up when the person says so. Electron does neither.
 */
export function follow(wantName: string, lentName: string): void {
  const world = globalThis as unknown as Record<string, unknown>
  const tell = world[wantName] as (text: string) => void
  delete world[wantName]
  if (!("mediaDevices" in navigator)) return
  const known = world[lentName] as Lent | undefined
  if (known) return known.begin()

  const say = (told: Wanted) => tell(JSON.stringify(told))
  const all: Record<WebDevice, Set<MediaStreamTrack>> = { microphone: new Set(), camera: new Set() }

  const drop = (track: MediaStreamTrack, device: WebDevice) => {
    if (all[device].delete(track) && all[device].size === 0) say({ over: device })
  }
  const keep = (track: MediaStreamTrack): MediaStreamTrack => {
    const device = track.kind === "audio" ? "microphone" : "camera"
    if (track.readyState === "live" && all[device].add(track).size === 1) say({ has: device })
    const { stop, clone } = track
    track.addEventListener("ended", () => drop(track, device))
    return Object.defineProperties(track, {
      clone: { value: () => keep(clone.call(track)) },
      stop: {
        value: () => {
          stop.call(track)
          drop(track, device)
        },
      },
    })
  }
  const keepAll = (stream: MediaStream) => {
    for (const track of stream.getTracks()) keep(track)
    return stream
  }
  // The browser's own copies the tracks past the `clone` of each.
  MediaStream.prototype.clone = function (this: MediaStream) {
    return new MediaStream(this.getTracks().map((track) => track.clone()))
  }
  const { getUserMedia } = MediaDevices.prototype
  MediaDevices.prototype.getUserMedia = async function (this: MediaDevices, wanted?: MediaStreamConstraints) {
    return keepAll(await getUserMedia.call(this, wanted))
  }
  // How it was asked before that, which Chrome still knows.
  type Old = (wanted: MediaStreamConstraints, got: (stream: MediaStream) => void, failed: () => void) => void
  const old = Navigator.prototype as unknown as Record<string, Old | undefined>
  for (const name of ["getUserMedia", "webkitGetUserMedia"]) {
    const ask = old[name]
    if (ask)
      old[name] = function (this: Navigator, wanted, got, failed) {
        ask.call(this, wanted, (stream) => got(keepAll(stream)), failed)
      }
  }
  const handle: Pick<Lent, "begin" | "end"> = {
    begin: () => {
      for (const device of ["microphone", "camera"] as const) if (all[device].size > 0) say({ has: device })
    },
    end: (device) => {
      for (const track of [...all[device]]) {
        track.stop()
        track.dispatchEvent(new Event("ended"))
      }
    },
  }
  Object.defineProperty(world, lentName, { value: handle })
}
