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
export type FilmMaker = Pick<WebPointer, "name" | "color">;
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

  let who: FilmMaker = { name: "", color: "" };
  const canvas = new OffscreenCanvas(0, 0);
  const pen = canvas.getContext("2d", { alpha: false })!;
  let encoder: VideoEncoder | undefined;
  /** The page as it is now. */
  let page: ImageBitmap | undefined;
  let keyAt = -Infinity;
  let failure: Error | undefined;
  let config: Uint8Array | undefined;
  const frames: Developed["frames"] = [];
  const pieces: Uint8Array[] = [];

  function begin(maker: FilmMaker): void {
    who = maker;
  }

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
      page = await createImageBitmap(new Blob([Uint8Array.fromBase64(data)], { type: "image/jpeg" }));
    }
    if (!page) return;
    if (!encoder) await prepare(page);
    // It may have got another size, as when the person opens it on a phone.
    const scale = Math.min(canvas.width / page.width, canvas.height / page.height);
    const [width, height] = [page.width * scale, page.height * scale];
    pen.resetTransform();
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.translate(Math.round((canvas.width - width) / 2), Math.round((canvas.height - height) / 2));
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
      circle(place.x, place.y, isDown ? 12.6 : 18, who.color);
      pen.globalAlpha = 1;
    } else {
      pen.save();
      pen.translate(place.x - TIP, place.y - TIP);
      pen.scale(ARROW_SCALE, ARROW_SCALE);
      pen.lineJoin = "round";
      pen.lineWidth = 3;
      pen.strokeStyle = RIM;
      pen.stroke(ARROW);
      pen.fillStyle = who.color;
      pen.fill(ARROW);
      pen.restore();
    }
    pen.font = "500 12px system-ui, sans-serif";
    const name = pen.measureText(who.name).width + 14;
    const [under, over] = by === "mouse" ? [20, 6] : [24, 24];
    const top = place.y + under + 24 <= high ? place.y + under : place.y - over - 20;
    const left = Math.max(4, Math.min(by === "mouse" ? place.x + 14 : place.x - name / 2, wide - 4 - name));
    pen.beginPath();
    pen.roundRect(left, top, name, 20, 6);
    pen.lineWidth = 3;
    pen.strokeStyle = RIM;
    pen.stroke();
    pen.fillStyle = who.color;
    pen.fill();
    pen.fillStyle = "#15171c";
    pen.textBaseline = "middle";
    pen.fillText(who.name, left + 7, top + 10.5);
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
    pen.strokeStyle = who.color;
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
