/** Chrome has it, and TypeScript not yet. */
declare const MediaStreamTrackProcessor: new (from: { track: MediaStreamTrack; maxBufferSize: number }) => {
  readable: ReadableStream<VideoFrame>;
};

/** The messages of screen-relay: a head of 20 bytes, and one of a frame. What reads them is `shell/frames.ts` of the web app. */
const MAGIC = 0x4e534c31;
const HEAD = 20;
const FRAME_HEAD = 12;
const FRAME = 1;
/** H.264, high profile: how many blocks of 16 px a picture, and a second, may have in each level. */
const LEVELS = [
  { codec: "avc1.64002a", picture: 8_704, second: 522_240 },
  { codec: "avc1.640033", picture: 36_864, second: 983_040 },
  { codec: "avc1.640034", picture: 36_864, second: 2_073_600 },
  { codec: "avc1.64003c", picture: 139_264, second: 4_177_920 },
];
/** How much may be on its way to who watches. What comes meanwhile is left out, but for the newest. */
const UNDERWAY_MS = 150;
/** A page that has come to rest is sent again, so that it gets as sharp as it is. */
const REST_MS = 200;
const MOST_AGAIN = 3;
/** The first time whole: an encoder leaves out what has not changed, with the traces that a scroll has left there. */
const WHOLE = 1;
/** Bits for each px of a picture. Letters need more than a film. */
const DETAIL = 0.08;
const LEAST_RATE = 10;
const MOST_SILENT = 60;
const LEAST_BITRATE = 4_000_000;
const MOST_BITRATE = 40_000_000;

let sequence = 0;
let drawn = 0;
let generation = 0;
let goOn: (() => void) | undefined;
const first = Promise.withResolvers<void>();

type Recording = {
  /** Of the page. */
  stream: MediaStream;
  /** The most pictures a second. */
  rate: number;
  /** What shows them knows by a new number that they are those of another encoder. This is the last one before. */
  generation: number;
  send: (frame: Uint8Array) => void;
  /** After the first frame: there will be no other. */
  ended: () => void;
};

/**
 * Sends a page that is recorded as H.264, until the one this runs in is closed: each of these has one page to send.
 * recorder.ts runs it in Electron, and extension.ts in the browsers of the person. Resolves with the first frame. A page
 * that stands still may have none until it moves, however long that is.
 */
export async function record(recording: Recording): Promise<void> {
  const all = encodeAll(recording);
  await Promise.race([all, first.promise]);
  void all.catch(() => {}).then(recording.ended);
}

/** Who watches is through with the frame of this number, and with those before it. */
export function drawnUpTo(number: number): void {
  // Of the encoder before this one, which had sent more.
  if (number > sequence) return;
  drawn = Math.max(drawn, number);
  goOn?.();
}

async function encodeAll({ stream, rate: wanted, generation: before, send }: Recording): Promise<void> {
  generation = before;
  /** Half of it when the encoder of this computer cannot do more. */
  let rate = wanted;
  const [track] = stream.getVideoTracks();
  if (!track) throw new Error("The page cannot be recorded");
  let encoder: VideoEncoder | undefined;
  let size = "";
  let needsKey = true;
  /** The newest one, for when it can go, and to send it again. */
  let last: VideoFrame | undefined;
  let isWaiting = false;
  let again = 0;
  let resting: ReturnType<typeof setTimeout> | undefined;
  const sizes = { width: 0, height: 0 };

  /** What went into the encoder since something came out of it. */
  let silent = 0;
  /** In bytes: the last whole picture, and what came since then. */
  let [whole, since] = [0, 0];
  /** With the next frame it is tried with half the rate. */
  const fail = () => {
    rate = Math.round(rate / 2);
    size = "";
  };

  const pack = (chunk: EncodedVideoChunk) => {
    silent = 0;
    if (chunk.type === "key") [whole, since] = [chunk.byteLength, 0];
    else since += chunk.byteLength;
    const bytes = new Uint8Array(HEAD + FRAME_HEAD + chunk.byteLength);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, MAGIC);
    view.setUint8(4, 1);
    view.setUint8(5, FRAME);
    view.setUint16(6, chunk.type === "key" ? 1 : 0);
    view.setUint32(8, generation);
    view.setUint32(12, ++sequence);
    view.setUint32(16, FRAME_HEAD + chunk.byteLength);
    view.setUint16(HEAD, sizes.width);
    view.setUint16(HEAD + 2, sizes.height);
    chunk.copyTo(bytes.subarray(HEAD + FRAME_HEAD));
    send(bytes);
    first.resolve();
  };

  const prepare = async (width: number, height: number) => {
    encoder?.close();
    encoder = undefined;
    const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
    for (; rate >= LEAST_RATE; rate = Math.round(rate / 2)) {
      const level = LEVELS.find(({ picture, second }) => blocks <= picture && blocks * rate <= second);
      if (!level) continue;
      const config: VideoEncoderConfig = {
        ...{ codec: level.codec, width, height, framerate: rate, latencyMode: "realtime", avc: { format: "annexb" } },
        bitrate: Math.min(MOST_BITRATE, Math.max(LEAST_BITRATE, width * height * rate * DETAIL)),
      };
      if (!(await VideoEncoder.isConfigSupported(config).catch(() => undefined))?.supported) continue;
      encoder = new VideoEncoder({ output: pack, error: fail });
      encoder.configure(config);
      break;
    }
    if (!encoder) throw new Error("This computer cannot make a video of the page");
    generation++;
    needsKey = true;
    silent = 0;
    Object.assign(sizes, { width, height });
  };

  const encode = () => {
    if (!last || encoder?.state !== "configured") return;
    const most = Math.max(3, Math.round((rate * UNDERWAY_MS) / 1000));
    if (sequence + encoder.encodeQueueSize - drawn >= most) return void (isWaiting = true);
    isWaiting = false;
    const frame = new VideoFrame(last, { timestamp: Math.round(performance.now() * 1000) });
    encoder.encode(frame, { keyFrame: needsKey });
    frame.close();
    // One said that it can do it, and then nothing came of it, not even an error.
    if (++silent > MOST_SILENT) return fail();
    needsKey = false;
    clearTimeout(resting);
    resting = setTimeout(() => {
      if (again++ >= MOST_AGAIN) return;
      // Not for a cursor that blinks: only after as much as it takes itself.
      if (again === WHOLE && since > whole) needsKey = true;
      encode();
    }, REST_MS);
  };

  goOn = () => void (isWaiting && encode());

  const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader();
  for (;;) {
    const { value: frame, done } = await reader.read();
    if (done) return;
    // An encoder takes even numbers only.
    const [width, height] = [frame.displayWidth & ~1, frame.displayHeight & ~1];
    if (size !== `${width}x${height}`) {
      size = `${width}x${height}`;
      await prepare(width, height);
    }
    last?.close();
    last = frame;
    again = 0;
    encode();
  }
}
