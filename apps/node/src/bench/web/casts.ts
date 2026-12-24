import { sizeIn, WEB, type WebListen, type WebShow } from "@veynode/protocol";

import type { BrowserEvent, BrowserLink } from "./cdp";
import { Pictures } from "./pictures";

/** Brings the picture of a page to who watches it, in one form or another, and what the page plays with a video. */
export type Cast = {
  /** Rejects when it cannot. */
  begin: () => Promise<void>;
  /** Whether this was about the picture, and not for who watches. */
  hear: (event: BrowserEvent) => boolean;
  /** Who watches is through with the picture of this number. */
  drawn: (number: number) => void;
  /** Before it begins too. */
  listen: (form: WebListen["form"]) => void;
  end: () => Promise<void>;
};
/** `kind`: one of `WEB`. */
export type SendPicture = (kind: number, payload: Uint8Array) => void;

const QUALITY = 80;
const TRY_MS = 50;
const MOST_TRIES = 40;

/** One JPEG after another, which every browser has. */
export class PictureCast implements Cast {
  readonly #process: BrowserLink;
  readonly #sessionId: string;
  readonly #show: WebShow;
  readonly #send: SendPicture;
  #pictures: Pictures | undefined;
  #isFirst = true;

  constructor(process: BrowserLink, sessionId: string, show: WebShow, send: SendPicture) {
    this.#process = process;
    this.#sessionId = sessionId;
    this.#show = show;
    this.#send = send;
  }

  async begin(): Promise<void> {
    this.#pictures = new Pictures((payload) => this.#send(WEB.picture, payload));
    this.#isFirst = true;
    const { width, height, scale } = this.#show;
    const cast = {
      ...{ format: "jpeg", quality: QUALITY, maxFramesInFlight: 2, sendLastFrame: true },
      ...{ maxWidth: Math.round(width * scale), maxHeight: Math.round(height * scale) },
    };
    // For a moment there is no page, while it goes from one to another. It may be ended meanwhile.
    for (let tries = 0; this.#pictures; tries++)
      try {
        return void (await this.#process.send("Page.startScreencast", cast, this.#sessionId));
      } catch (error) {
        if (tries === MOST_TRIES) throw error;
        await Bun.sleep(TRY_MS);
      }
  }

  hear({ method, params, sessionId }: BrowserEvent): boolean {
    if (method !== "Page.screencastFrame" || sessionId !== this.#sessionId) return false;
    void this.#process.send("Page.screencastFrameAck", { sessionId: params.sessionId }, sessionId).catch(() => {});
    const data = params.data as string;
    // The first is the last one there was, maybe in the shape from before: one in this shape is on its way then.
    if (!this.#isFirst || this.#hasShape(Buffer.from(data, "base64"))) this.#pictures?.add(data);
    this.#isFirst = false;
    return true;
  }

  /** Up to a px. It can be less sharp than was asked for: how much a browser has depends on its computer's screen. */
  #hasShape(picture: Uint8Array): boolean {
    const { width, height } = this.#show;
    const size = sizeIn((index) => picture[index] ?? NaN);
    return size === undefined || Math.abs(size.width * height - size.height * width) <= width + height;
  }

  drawn(): void {
    this.#pictures?.drawn();
  }

  listen(): void {}

  async end(): Promise<void> {
    this.#pictures = undefined;
    await this.#process.send("Page.stopScreencast", {}, this.#sessionId).catch(() => {});
  }
}

/** A video that ends by itself is begun again, but not one that has not even lasted so long. */
const LASTED_MS = 5_000;

/**
 * A video, and one JPEG after another until its first frame comes: the first video of a browser takes seconds. Where
 * none comes, or no other, they are what there is.
 */
export class VideoCast implements Cast {
  readonly #pictures: Cast;
  readonly #make: () => Cast;
  #video: Cast | undefined;
  /** Frames of the video are there, and no picture is to come after them. */
  #films = false;
  #isOver = false;
  #form: WebListen["form"];

  /** `video`: makes one, which says by `onEnd` that no other frame comes. */
  constructor(
    send: SendPicture,
    pictures: (send: SendPicture) => Cast,
    video: (send: SendPicture, onEnd: () => void) => Cast,
  ) {
    this.#pictures = pictures((kind, payload) => this.#films || send(kind, payload));
    const sendFrame: SendPicture = (kind, payload) => {
      if (this.#isOver) return;
      this.#films ||= kind === WEB.frame;
      send(kind, payload);
    };
    this.#make = () => {
      const began = Date.now();
      return video(sendFrame, () => void this.#goBack(Date.now() - began > LASTED_MS));
    };
  }

  async begin(): Promise<void> {
    await this.#pictures.begin();
    void this.#film();
  }

  hear(event: BrowserEvent): boolean {
    return this.#pictures.hear(event) || this.#video?.hear(event) === true;
  }

  drawn(number: number): void {
    (this.#films ? this.#video : this.#pictures)?.drawn(number);
  }

  listen(form: WebListen["form"]): void {
    this.#form = form;
    this.#video?.listen(form);
  }

  async end(): Promise<void> {
    this.#isOver = true;
    await Promise.all([this.#pictures.end(), this.#video?.end()]);
  }

  async #film(): Promise<void> {
    if (this.#isOver) return;
    const video = (this.#video = this.#make());
    video.listen(this.#form);
    const hasCome = await video.begin().then(
      () => true,
      () => false,
    );
    // It may have broken off again by now.
    if (this.#isOver || this.#video !== video) return;
    await (hasCome ? this.#pictures : video).end();
  }

  /** To the pictures, and then on to another video or not. */
  async #goBack(films: boolean): Promise<void> {
    if (this.#isOver) return;
    const video = this.#video;
    this.#video = undefined;
    this.#films = false;
    await Promise.all([video?.end(), this.#pictures.begin().catch(() => {})]);
    if (films) await this.#film();
  }
}

/** `recorded`: in base64, a frame of the video or a part of the sound, with its kind before it, which this returns. */
export function sendRecorded(send: SendPicture, recorded: string): number {
  const bytes = Buffer.from(recorded, "base64");
  const kind = bytes[0]!;
  send(kind, bytes.subarray(1));
  return kind;
}

/** The video that Veynode's own browser makes: main/window/unseen.ts. */
export class OwnCast implements Cast {
  readonly #process: BrowserLink;
  readonly #sessionId: string;
  readonly #show: WebShow;
  readonly #send: SendPicture;
  readonly #onEnd: () => void;

  /** `onEnd`: no other picture comes, though it began well. */
  constructor(process: BrowserLink, sessionId: string, show: WebShow, send: SendPicture, onEnd: () => void) {
    this.#process = process;
    this.#sessionId = sessionId;
    this.#show = show;
    this.#send = send;
    this.#onEnd = onEnd;
  }

  async begin(): Promise<void> {
    await this.#process.send("Veynode.show", this.#show, this.#sessionId);
  }

  hear({ method, params, sessionId }: BrowserEvent): boolean {
    if (method !== "Veynode.recorded" || sessionId !== this.#sessionId) return false;
    if (params.data === "") this.#onEnd();
    else sendRecorded(this.#send, params.data as string);
    return true;
  }

  drawn(number: number): void {
    void this.#process.send("Veynode.drawn", { number }, this.#sessionId).catch(() => {});
  }

  listen(form: WebListen["form"]): void {
    void this.#process.send("Veynode.listen", { form }, this.#sessionId).catch(() => {});
  }

  async end(): Promise<void> {
    await this.#process.send("Veynode.hide", {}, this.#sessionId).catch(() => {});
  }
}
