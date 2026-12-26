import type { WebPointer } from "@veynode/protocol";

import type { BrowserEvent } from "./cdp";
import type { Developed, FilmedHand, FilmMaker, Shot } from "./film-page";
import type { Look } from "./look";
import { mp4Of } from "./mp4";

/** What the page drew, as a JPEG, and how large the page was then, in its own px. Times are in ms. */
type Picture = { data: string; at: number; width: number; height: number };
type Move = Pick<WebPointer, "x" | "y" | "by" | "isDown" | "ms"> & { at: number };
/** `end`: how long it is. `isCut`: there was more. `like`: a picture as large as the page is for most of it. */
export type Filmed = { shots: Shot[]; end: number; isCut: boolean; like: string };
export type FilmRights = { isFree: () => boolean; may: (look: Look) => Promise<boolean> };

/** The longer side of the film, in px. */
const MOST_PIXELS = 1600;
const QUALITY = 85;
/** No picture of the page sooner after the last one. */
const APART_MS = 40;
const FRAME_MS = 1000 / 30;
/** One that is drawn has its first picture long before this. */
const FIRST_MS = 3_000;
/** An agent thinks between two steps. Longer than this nothing stands still in the film. */
const STILL_MS = 900;
/** How it came out is seen for longer. */
const LAST_MS = 1_800;
const RING_MS = 350;
/** A finger is seen for so long after it was lifted. */
const LIFTED_MS = 500;
/** A size that the page has for less is one on the way to another, as while the person makes a panel wider. */
const PASSING_MS = 400;
const MOST_FILM_MS = 60_000;
/** An agent that forgets it does not go on for ever. */
const MOST_TAKE_MS = 5 * 60_000;
const MOST_BYTES = 150 * 1024 * 1024;
/** What blinks, such as the cursor in a field, goes back and forth between so many pictures. */
const BLINKS = 4;
const REST_MS = 500;
const PATIENCE_MS = 4_000;

const FROM_ELSEWHERE = /^Page\.frame(Navigated|Attached|Detached)$/;

/**
 * Films the page of a tab for an agent, in a session of its own, so who watches the page has nothing of it. There is only
 * in it what the agent may see: `isFree` says so at once, as when the person does something by hand there, and `may` asks
 * what is on the page now, each time that a frame in it has become another one.
 */
export class Film {
  readonly #look: Look;
  readonly #may: FilmRights;
  readonly #onEnd: () => void;
  readonly #pictures: Picture[] = [];
  readonly #moves: Move[] = [];
  readonly #first = Promise.withResolvers<void>();
  /** Until it is known whether they may be in it. */
  #fresh: Picture[] = [];
  #isSure = false;
  #checking: Promise<void> | undefined;
  #bytes = 0;
  /** When it last looked as it had not before. */
  #movedAt = 0;
  #limit: Timer | undefined;
  #endedAt: number | undefined;

  constructor(look: Look, may: FilmRights, onEnd: () => void) {
    this.#look = look;
    this.#may = may;
    this.#onEnd = onEnd;
  }

  async begin(url: string): Promise<void> {
    this.#limit = setTimeout(() => void this.end(), MOST_TAKE_MS);
    await this.#look.begin(url);
    await this.#look.ask("Page.startScreencast", {
      ...{ format: "jpeg", quality: QUALITY, maxWidth: MOST_PIXELS, maxHeight: MOST_PIXELS },
    });
    const late = setTimeout(
      () => this.#first.reject(new Error("The page is not drawn: its tab has to be in front, as open_page has it")),
      FIRST_MS,
    );
    await this.#first.promise.finally(() => clearTimeout(late));
  }

  hear(event: BrowserEvent): void {
    this.#look.hear(event);
    if (FROM_ELSEWHERE.test(event.method)) this.#isSure = false;
    if (event.method !== "Page.screencastFrame" || this.#endedAt !== undefined) return;
    const { data, metadata, sessionId } = event.params as {
      data: string;
      sessionId: number;
      metadata: { timestamp?: number; deviceWidth: number; deviceHeight: number };
    };
    // It gets the next one only then.
    setTimeout(() => void this.#look.ask("Page.screencastFrameAck", { sessionId }).catch(() => {}), APART_MS);
    if (!this.#may.isFree()) {
      this.#fresh = [];
      return;
    }
    const { timestamp, deviceWidth: width, deviceHeight: height } = metadata;
    this.#fresh.push({ data, at: timestamp === undefined ? Date.now() : timestamp * 1000, width, height });
    this.#checking ??= this.#check().finally(() => (this.#checking = undefined));
  }

  async #check(): Promise<void> {
    while (this.#fresh.length > 0) {
      if (!this.#isSure) {
        this.#isSure = true;
        const isAllowed = await this.#may.may(this.#look).catch(() => false);
        // A frame has become another one meanwhile.
        if (isAllowed && !this.#isSure) continue;
        this.#isSure = isAllowed;
      }
      const fresh = this.#fresh.splice(0);
      if (!this.#isSure || !this.#may.isFree()) continue;
      for (const picture of fresh) {
        if (isNew(picture, this.#pictures.slice(-BLINKS))) this.#movedAt = Date.now();
        this.#pictures.push(picture);
      }
      this.#bytes += fresh.reduce((sum, { data }) => sum + data.length, 0);
      this.#first.resolve();
      if (this.#bytes > MOST_BYTES) void this.end();
    }
  }

  /** The agent's hand goes there. */
  point({ x, y, by, isDown, ms }: Pick<WebPointer, "x" | "y" | "by" | "isDown" | "ms">): void {
    if (this.#endedAt !== undefined) return;
    if (this.#moves.length === 0) this.#beginAsItIs();
    this.#moves.push({ x, y, by, isDown, ms, at: Date.now() });
  }

  /** Waits until the page has the size it is seen in: it may have just come up beside the talk. */
  async settle(): Promise<void> {
    await this.rest();
    if (this.#moves.length === 0) this.#beginAsItIs();
  }

  /** A film has one size, that of its first picture. Those before the page got the one it has now are left out. */
  #beginAsItIs(): void {
    const now = this.#pictures.at(-1);
    const other = this.#pictures.findLastIndex(({ width, height }) => width !== now?.width || height !== now.height);
    for (const { data } of this.#pictures.splice(0, other + 1)) this.#bytes -= data.length;
  }

  /** Waits until what has begun on the page is over, or the film would end in the middle of it. But not for ever. */
  async rest(): Promise<void> {
    const late = Date.now() + PATIENCE_MS;
    while (this.#endedAt === undefined && Date.now() < Math.min(late, this.#movedAt + REST_MS)) await Bun.sleep(50);
  }

  /** What is in it, frame by frame. It films no more after this. */
  async end(): Promise<Filmed> {
    if (this.#endedAt === undefined) {
      this.#endedAt = Date.now();
      clearTimeout(this.#limit);
      await this.#look.ask("Page.stopScreencast").catch(() => {});
      this.#onEnd();
    }
    await this.#checking;
    return cut(this.#pictures, this.#moves);
  }
}

/** Leaves out where nothing happens, and says what is seen in each frame of the rest. */
export function cut(all: Picture[], moves: Move[]): Filmed {
  const pictures = withoutPassing(all);
  const [first] = pictures;
  if (!first) return { shots: [], end: 0, isCut: false, like: "" };
  /** From when to when something moves. */
  const busy: [from: number, to: number][] = [[first.at, first.at]];
  pictures.forEach((picture, index) => {
    if (isNew(picture, pictures.slice(Math.max(0, index - BLINKS), index))) busy.push([picture.at, picture.at]);
  });
  for (const { at, ms, isDown } of moves) if (at >= first.at) busy.push([at, at + ms + (isDown ? RING_MS : 0)]);
  busy.sort(([a], [b]) => a - b);

  const shots: Shot[] = [];
  /** Of the film, and of the page: how much later that is. */
  let [now, away, last] = [0, first.at, first.at];
  let [seen, shown] = [-1, ""];
  /** For how many frames the page has each size. */
  const sizes = new Map<string, { data: string; frames: number }>();
  /** Up to this time of the page. */
  const film = (until: number) => {
    for (; now + away < until && now < MOST_FILM_MS; now += FRAME_MS) {
      const time = now + away;
      let index = seen;
      while (index + 1 < pictures.length && pictures[index + 1]!.at <= time) index++;
      const { data, width, height } = pictures[index]!;
      const size = sizes.get(`${width} ${height}`) ?? { data, frames: 0 };
      sizes.set(`${width} ${height}`, { ...size, frames: size.frames + 1 });
      const hand = handAt(time, moves, pictures[index]!);
      const how = JSON.stringify(hand) ?? "";
      if (index === seen && how === shown) continue;
      shots.push({ at: now, ...(index !== seen && { data }), ...(hand && { hand }) });
      [seen, shown] = [index, how];
    }
  };
  for (const [from, to] of busy) {
    if (from > last + STILL_MS) {
      film(last + STILL_MS);
      away = from - now;
    }
    last = Math.max(last, to);
  }
  film(last + LAST_MS);
  const like = [...sizes.values()].reduce((most, size) => (size.frames > most.frames ? size : most)).data;
  return { shots, end: now, isCut: now >= MOST_FILM_MS, like };
}

/** Without the pictures of a size that the page only had on the way to another. */
function withoutPassing(pictures: Picture[]): Picture[] {
  const isLike = (one: Picture, other: Picture) => one.width === other.width && one.height === other.height;
  const runs: Picture[][] = [];
  for (const picture of pictures) {
    const run = runs.at(-1);
    if (run && isLike(run[0]!, picture)) run.push(picture);
    else runs.push([picture]);
  }
  return runs
    .filter((run, index) => {
      const next = runs[index + 1];
      return index === 0 || !next || next[0]!.at - run[0]!.at >= PASSING_MS;
    })
    .flat();
}

const isNew = ({ data }: Picture, before: Picture[]): boolean => !before.some((one) => one.data === data);

function handAt(time: number, moves: Move[], { width, height }: Picture): FilmedHand | undefined {
  const index = moves.findLastIndex(({ at }) => at <= time);
  const move = moves[index];
  if (!move) return undefined;
  const { at, ms, by, isDown } = move;
  if (by === "finger" && time > at + ms + LIFTED_MS && !isDown) return undefined;
  const from = moves[index - 1]?.by === by ? moves[index - 1]! : move;
  const done = ms === 0 ? 1 : Math.min(1, (time - at) / ms);
  // What it holds comes along evenly.
  const way = isDown ? done : done * done * (3 - 2 * done);
  const pressed = moves.findLast((one, index) => one.at <= time && one.isDown && !moves[index - 1]?.isDown);
  const opened = pressed?.by === "mouse" ? (time - pressed.at) / RING_MS : 1;
  return {
    x: (from.x + (move.x - from.x) * way) / width,
    y: (from.y + (move.y - from.y) * way) / height,
    px: 1 / width,
    ...{ by, isDown },
    ...(pressed && opened < 1 && { ring: { x: pressed.x / width, y: pressed.y / height, done: opened } }),
  };
}

const DEVELOP_MS = 30_000;

/** Makes a video file of it, in that page. */
export async function develop(look: Look, { shots, end, like }: Filmed, who: FilmMaker): Promise<Uint8Array> {
  const run = async (name: string, ...args: unknown[]): Promise<unknown> => {
    const expression = `${name}(${args.map((arg) => JSON.stringify(arg)).join(", ")})`;
    const how = { expression, awaitPromise: true, returnByValue: true };
    const { result, exceptionDetails } = await look.ask("Runtime.evaluate", how, DEVELOP_MS);
    const { exception } = (exceptionDetails ?? {}) as { exception?: { description?: string } };
    if (exceptionDetails) throw new Error(`There is no video: ${exception?.description?.split("\n")[0]}`);
    return (result as { value?: unknown }).value;
  };
  await look.settled();
  await run("begin", who, like);
  for (const shot of shots) await run("draw", shot);
  const { width, height, config, frames, data } = (await run("end")) as Developed;
  const [read, all] = [Buffer.from(config, "base64"), Buffer.from(data, "base64")];
  return mp4Of({ width, height, frames, end, config: read, data: all });
}
