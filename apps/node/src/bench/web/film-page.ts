import type { WebPointer } from "@veynode/protocol";

/** Where the agent's hand is, as parts of the picture. `ring`: how far the one of a click has opened. `px`: one of the page. */
export type FilmedHand = {
  x: number;
  y: number;
  px: number;
  by: WebPointer["by"];
  isDown: boolean;
  ring?: { x: number; y: number; done: number };
};
/** One frame of the film. Without `data` the page is as it was in the one before. */
export type Shot = { at: number; data?: string; hand?: FilmedHand };
/** `badge`: the mark at its pointer, a square PNG in base64. */
export type FilmMaker = { color: string; badge: string };
/** All in base64. */
export type Developed = {
  width: number;
  height: number;
  config: string;
  frames: { at: number; size: number; isKey: boolean }[];
  data: string;
};

/**
 * Runs in a page that nobody sees, which gets it as a text (`develop` of film.ts): so all that it needs is within it. It
 * draws the agent's hand into the pictures of a page, and makes H.264 of them.
 */
export function filmPage(): void {
  /** H.264 that phones play too: high profile, of two levels, and what nearly every encoder has. */
  const CODECS = ["avc1.64002a", "avc1.640033", "avc1.4d0033", "avc1.42e033"];
  /** Bits a second for each px. Most of a page stands still. */
  const DETAIL = 2.5;
  const LEAST_BITRATE = 1_000_000;
  /** One can go to a place in the film from each of these. */
  const KEY_MS = 2_000;
  const MOST_WAITING = 4;

  /** The arrow of `AgentPointer` in the web app, in px of the page, with its tip at 0. */
  const ARROW = new Path2D(
    "M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z",
  );
  const ARROW_SCALE = 26 / 24;
  const TIP = 4.5;
  const RIM = "#fff";

  /** As large as `badgePicture` has it. */
  const BADGE = 28;

  let color = "";
  let badge: ImageBitmap | undefined;
  const canvas = new OffscreenCanvas(0, 0);
  const pen = canvas.getContext("2d", { alpha: false })!;
  let encoder: VideoEncoder | undefined;
  /** The page as it is now. */
  let page: ImageBitmap | undefined;
  /** What is beside it where it has another shape than the film: its colour at the near edge, and at the far one. */
  let grounds: [near: string, far: string] | undefined;
  let keyAt = -Infinity;
  let failure: Error | undefined;
  let config: Uint8Array | undefined;
  const frames: Developed["frames"] = [];
  const pieces: Uint8Array[] = [];

  async function begin(who: FilmMaker, like: string): Promise<void> {
    color = who.color;
    badge = await createImageBitmap(new Blob([Uint8Array.fromBase64(who.badge)], { type: "image/png" }));
    const picture = await pictureOf(like);
    await prepare(picture);
    picture.close();
  }

  const pictureOf = (data: string): Promise<ImageBitmap> =>
    createImageBitmap(new Blob([Uint8Array.fromBase64(data)], { type: "image/jpeg" }));

  async function prepare({ width, height }: ImageBitmap): Promise<void> {
    // An encoder takes even numbers only.
    [canvas.width, canvas.height] = [width & ~1, height & ~1];
    const bitrate = Math.max(LEAST_BITRATE, width * height * DETAIL);
    for (const codec of CODECS) {
      const wanted: VideoEncoderConfig = { codec, width: canvas.width, height: canvas.height, bitrate, framerate: 30 };
      if (!(await VideoEncoder.isConfigSupported(wanted).catch(() => undefined))?.supported) continue;
      encoder = new VideoEncoder({
        output: (chunk, about) => {
          const { description } = about?.decoderConfig ?? {};
          if (description) config = bytesOf(description);
          const piece = new Uint8Array(chunk.byteLength);
          chunk.copyTo(piece);
          pieces.push(piece);
          frames.push({ at: chunk.timestamp / 1000, size: piece.length, isKey: chunk.type === "key" });
        },
        error: (error) => (failure = error),
      });
      encoder.configure(wanted);
      return;
    }
    throw new Error("This browser makes no video");
  }

  const bytesOf = (from: AllowSharedBufferSource): Uint8Array =>
    ArrayBuffer.isView(from)
      ? new Uint8Array(from.buffer, from.byteOffset, from.byteLength).slice()
      : new Uint8Array(from).slice();

  async function draw({ at, data, hand }: Shot): Promise<void> {
    if (data !== undefined) {
      page?.close();
      page = await pictureOf(data);
      grounds = undefined;
    }
    if (!page) return;
    // It may have got another size, as when the person opens it on a phone.
    const scale = Math.min(canvas.width / page.width, canvas.height / page.height);
    const [width, height] = [page.width * scale, page.height * scale];
    pen.resetTransform();
    const [left, top] = [Math.round((canvas.width - width) / 2), Math.round((canvas.height - height) / 2)];
    if (left > 0 || top > 0) {
      grounds ??= groundsOf(page, left > 0);
      const [wide, high] = left > 0 ? [canvas.width / 2, canvas.height] : [canvas.width, canvas.height / 2];
      grounds.forEach((ground, index) => {
        pen.fillStyle = ground;
        pen.fillRect(left > 0 ? index * wide : 0, left > 0 ? 0 : index * high, wide, high);
      });
    }
    pen.translate(left, top);
    pen.drawImage(page, 0, 0, width, height);
    if (hand) drawHand(hand, width, height);
    while (encoder!.encodeQueueSize > MOST_WAITING && !failure)
      await new Promise((resolve) => encoder!.addEventListener("dequeue", resolve, { once: true }));
    if (failure) throw failure;
    const frame = new VideoFrame(canvas, { timestamp: Math.round(at * 1000) });
    const keyFrame = at - keyAt >= KEY_MS;
    if (keyFrame) keyAt = at;
    encoder!.encode(frame, { keyFrame });
    frame.close();
  }

  /** The colour that most of each edge has: left and right, or top and bottom. */
  function groundsOf(picture: ImageBitmap, isBeside: boolean): [near: string, far: string] {
    const { width, height } = picture;
    const [wide, high] = isBeside ? [1, height] : [width, 1];
    const edge = new OffscreenCanvas(wide, high).getContext("2d", { alpha: false, willReadFrequently: true })!;
    const colorAt = (x: number, y: number): string => {
      edge.drawImage(picture, -x, -y);
      const { data } = edge.getImageData(0, 0, wide, high);
      const counts = new Map<string, number>();
      let most = "";
      for (let at = 0; at < data.length; at += 4) {
        const one = `rgb(${data[at]}, ${data[at + 1]}, ${data[at + 2]})`;
        counts.set(one, (counts.get(one) ?? 0) + 1);
        if (counts.get(one)! > (counts.get(most) ?? 0)) most = one;
      }
      return most;
    };
    return [colorAt(0, 0), isBeside ? colorAt(width - 1, 0) : colorAt(0, height - 1)];
  }

  /** As `AgentPointer` and hardware.css have it. */
  function drawHand({ x, y, px, by, isDown, ring }: FilmedHand, width: number, height: number): void {
    pen.scale(width * px, width * px);
    const [wide, high] = [1 / px, height / (width * px)];
    const place = { x: x * wide, y: y * high };
    if (ring) {
      pen.globalAlpha = Math.min(1, (1 - ring.done) / 0.6);
      circle(ring.x * wide, ring.y * high, 20 * (0.2 + 0.8 * (1 - (1 - ring.done) ** 3)), "transparent");
      pen.globalAlpha = 1;
    }
    if (by === "finger") {
      pen.globalAlpha = isDown ? 0.8 : 0.4;
      circle(place.x, place.y, isDown ? 12.6 : 18, color);
      pen.globalAlpha = 1;
    } else {
      pen.save();
      pen.translate(place.x - TIP, place.y - TIP);
      pen.scale(ARROW_SCALE, ARROW_SCALE);
      pen.lineJoin = "round";
      pen.lineWidth = 3;
      pen.strokeStyle = RIM;
      pen.stroke(ARROW);
      pen.fillStyle = color;
      pen.fill(ARROW);
      pen.restore();
    }
    const half = BADGE / 2;
    const [across, down] = by === "mouse" ? [24, 26] : [0, 34];
    const top = place.y + down + half <= high ? place.y + down : place.y - (by === "mouse" ? 16 : 34);
    const left = Math.max(half, Math.min(place.x + across, wide - half));
    pen.drawImage(badge!, left - half, top - half, BADGE, BADGE);
  }

  function circle(x: number, y: number, radius: number, fill: string): void {
    pen.beginPath();
    pen.arc(x, y, radius, 0, 2 * Math.PI);
    pen.fillStyle = fill;
    pen.fill();
    pen.lineWidth = 4;
    pen.strokeStyle = RIM;
    pen.stroke();
    pen.lineWidth = 2;
    pen.strokeStyle = color;
    pen.stroke();
  }

  async function end(): Promise<Developed> {
    await encoder?.flush();
    if (failure) throw failure;
    if (!config) throw new Error("This browser makes no video");
    const data = new Uint8Array(await new Blob(pieces as BlobPart[]).arrayBuffer()).toBase64();
    return { width: canvas.width, height: canvas.height, config: config.toBase64(), frames, data };
  }

  Object.assign(globalThis, { begin, draw, end });
}
