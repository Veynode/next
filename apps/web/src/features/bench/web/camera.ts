const CODEC = "vp8"
/** Larger than that is a lot to send, and nobody sees it in the picture of a call. */
const MOST = { width: 1280, height: 720 }
const RATE = 30
/** Bits for each px of a picture. */
const DETAIL = 0.08
/** So often a frame says all by itself: for who begins to watch in the middle, or has lost one. */
const KEY_MS = 4_000

type Seen = { bytes: Uint8Array; isKey: boolean }

/** Numbers as wishes: one that this camera cannot do is no reason to have no picture at all. */
export function wish(wanted: MediaTrackConstraints): MediaTrackConstraints {
  const numberIn = (value: ConstrainULong | undefined, most: number) => {
    const { exact, ideal, max } = typeof value === "object" ? value : { exact: value }
    return Math.min(most, exact ?? ideal ?? max ?? most)
  }
  // Of one that says only how wide it is to be, the camera knows best how high that is.
  const has = (side: "width" | "height") => wanted[side] !== undefined || (!wanted.width && !wanted.height)
  const { facingMode: facing } = wanted
  const said = typeof facing === "object" && !Array.isArray(facing) ? (facing.exact ?? facing.ideal) : facing
  return {
    ...(has("width") && { width: { ideal: numberIn(wanted.width, MOST.width) } }),
    ...(has("height") && { height: { ideal: numberIn(wanted.height, MOST.height) } }),
    frameRate: { ideal: numberIn(wanted.frameRate as ConstrainULong, RATE) },
    ...(said !== undefined && { facingMode: { ideal: said } }),
  }
}

/**
 * Films with the camera of this device until what it resolves to is called. Fails when the person does not allow it, or
 * when this browser cannot make a video. `see`: whether there was room for the frame. `ended`: it was unplugged.
 */
export async function openCamera(
  wanted: MediaTrackConstraints,
  { hasRoom, see, ended }: { hasRoom: () => boolean; see: (frame: Seen) => void; ended: () => void },
): Promise<() => void> {
  if (!("VideoEncoder" in globalThis)) throw new Error("This browser cannot send a video")
  const stream = await navigator.mediaDevices.getUserMedia({ video: wish(wanted) })
  const film = document.createElement("video")
  // An iPhone's camera films lying on its side, and only what is drawn stands upright.
  const canvas = new OffscreenCanvas(1, 1)
  const context = canvas.getContext("2d", { alpha: false })
  let encoder: VideoEncoder | undefined
  let size = ""
  let keyAt = -Infinity
  let isOver = false
  const stop = () => {
    isOver = true
    for (const track of stream.getTracks()) track.stop()
    film.srcObject = null
    if (encoder?.state === "configured") encoder.close()
  }
  const fail = () => {
    if (isOver) return
    stop()
    ended()
  }
  for (const track of stream.getTracks()) track.onended = fail

  const encode = () => {
    const { videoWidth: width, videoHeight: height } = film
    if (width === 0 || !hasRoom()) return
    // It turns with the phone.
    if (size !== `${width}x${height}`) {
      size = `${width}x${height}`
      if (encoder?.state === "configured") encoder.close()
      Object.assign(canvas, { width, height })
      encoder = new VideoEncoder({
        output: (chunk) => {
          const bytes = new Uint8Array(chunk.byteLength)
          chunk.copyTo(bytes)
          if (!isOver) see({ bytes, isKey: chunk.type === "key" })
        },
        error: fail,
      })
      const bitrate = Math.round(width * height * RATE * DETAIL)
      encoder.configure({ codec: CODEC, width, height, bitrate, framerate: RATE, latencyMode: "realtime" })
      keyAt = -Infinity
    }
    const now = performance.now()
    const keyFrame = now - keyAt > KEY_MS
    if (keyFrame) keyAt = now
    context?.drawImage(film, 0, 0, width, height)
    const frame = new VideoFrame(canvas, { timestamp: Math.round(now * 1000) })
    encoder?.encode(frame, { keyFrame })
    frame.close()
  }
  const step = () => {
    if (isOver) return
    // First, so that one bad frame is not the last one.
    film.requestVideoFrameCallback(step)
    encode()
  }
  try {
    Object.assign(film, { muted: true, playsInline: true, srcObject: stream })
    await film.play()
  } catch (error) {
    stop()
    throw error
  }
  film.requestVideoFrameCallback(step)
  return stop
}
