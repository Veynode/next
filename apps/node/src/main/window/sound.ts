import { WEB, type WebListen } from "@veynode/protocol";

/** Chrome has it, and TypeScript not yet. */
declare const MediaStreamTrackProcessor: new (from: { track: MediaStreamTrack }) => {
  readable: ReadableStream<AudioData>;
};

const RATE = 48_000;
/** The samples of 20 ms. */
const PACKET = 960;
const SIDES = 2;
const BITRATE = 128_000;
/** So many packets of silence go out after a sound: then who hears it knows that this is no gap, and that it is over. */
const HOLD = 10;
/** Quieter than PCM of 16 bit can say. */
const SILENT = 1 / 0x8000;

let form: WebListen["form"];
/** In which form who watches wants to hear the page. Undefined: not at all. */
export const listen = (to: WebListen["form"]): void => void (form = to);

/**
 * Sends what a page that is recorded plays, while somebody listens (`listen`), and nothing while it is silent. `send`
 * gets it as `WEB.sound` says, with that before it. Returns once the page ends.
 */
export async function recordSound(stream: MediaStream, send: (packet: Uint8Array) => void): Promise<void> {
  const [played] = stream.getAudioTracks();
  if (!played) return;
  const reader = new MediaStreamTrackProcessor({ track: await atRate(played) }).readable.getReader();
  let encoder: AudioEncoder | undefined;
  let time = 0;
  let filled = 0;
  let quiet = HOLD;
  /** One side after the other. */
  const packet = new Float32Array(PACKET * SIDES);

  const sendAs = (kind: number, bytes: number, write: (into: Uint8Array) => void) => {
    const message = new Uint8Array(2 + bytes);
    message[0] = WEB.sound;
    message[1] = kind;
    write(message.subarray(2));
    send(message);
  };
  const encode = () => {
    if (encoder?.state !== "configured") {
      encoder = new AudioEncoder({
        output: (chunk) => sendAs(0, chunk.byteLength, (into) => chunk.copyTo(into)),
        // The next packet gets another one.
        error: () => {},
      });
      const config = { codec: "opus", sampleRate: RATE, numberOfChannels: SIDES, bitrate: BITRATE };
      encoder.configure({ ...config, opus: { frameDuration: (PACKET / RATE) * 1e6 } });
    }
    const data = new AudioData({
      ...{ format: "f32-planar", sampleRate: RATE, numberOfFrames: PACKET, numberOfChannels: SIDES },
      ...{ timestamp: time, data: packet },
    });
    time += (PACKET / RATE) * 1e6;
    encoder.encode(data);
    data.close();
  };
  const end = () => {
    quiet = packet.some((sample) => Math.abs(sample) >= SILENT) ? 0 : quiet + 1;
    if (form === undefined || quiet > HOLD) return;
    if (form === "opus") return encode();
    sendAs(1, packet.length * 2, (into) => {
      const view = new DataView(into.buffer, into.byteOffset);
      for (let i = 0; i < PACKET; i++)
        for (let side = 0; side < SIDES; side++) {
          const sample = Math.max(-1, Math.min(1, packet[side * PACKET + i]!));
          view.setInt16((i * SIDES + side) * 2, sample * 0x7fff, true);
        }
    });
  };

  for (;;) {
    const { value: data, done } = await reader.read();
    if (done) return;
    for (let taken = 0; taken < data.numberOfFrames;) {
      const count = Math.min(PACKET - filled, data.numberOfFrames - taken);
      for (let side = 0; side < SIDES; side++)
        data.copyTo(packet.subarray(side * PACKET + filled, side * PACKET + filled + count), {
          ...{ planeIndex: Math.min(side, data.numberOfChannels - 1), format: "f32-planar" },
          ...{ frameOffset: taken, frameCount: count },
        });
      taken += count;
      filled += count;
      if (filled < PACKET) continue;
      filled = 0;
      end();
    }
    data.close();
  }
}

/** Electron gives it as this computer's speakers have it, whatever it is asked for. */
async function atRate(track: MediaStreamTrack): Promise<MediaStreamTrack> {
  if (track.getSettings().sampleRate === RATE) return track;
  const context = new AudioContext({ sampleRate: RATE });
  const end = new MediaStreamAudioDestinationNode(context, { channelCount: SIDES });
  context.createMediaStreamSource(new MediaStream([track])).connect(end);
  await context.resume();
  return end.stream.getAudioTracks()[0]!;
}
