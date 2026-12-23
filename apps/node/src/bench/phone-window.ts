import type { ScreenPart, ScreenWindow } from "@veynode/protocol";

import { answerOf } from "../programs";

type Size = { width: number; height: number };
type Area = Size & { x: number; y: number };
/** What the program says. Without a window nothing is in front, such as on an empty desktop. */
type Front = { screen: Area; area: Area } & Partial<{
  window: number;
  app: number;
  frame: Area;
  menu: Area;
  isFull: boolean;
}>;
type Tell = (window: ScreenWindow | null) => void;

/** `front`: the program that knows the window in front. `hands`: how agent-desktop is started, which moves windows. */
export type PhonePrograms = { front: string; hands: string[] };

/** So many points of the computer in one px of the phone: less, and many apps do not fit any more. */
const POINTS = 1.2;
const MOVE_MS = 5_000;
/** The program looks four times a second. After a move it has the window's new place by then. */
const SEEN_MS = 400;
/** A page that is drawn anew, as when a phone is turned, comes back sooner than this. */
const AWAY_MS = 2_000;
/** A sheet or a dialog may stand out of its window so far. */
const OVER = 8;

/** Where a window has the shape of the phone's page, as large as the screen lets it: at the top, in the middle. */
export function placeFor({ width, height }: Size, area: Area): Area {
  const by = Math.min(POINTS, area.width / width, area.height / height);
  const size = { width: Math.round(width * by), height: Math.round(height * by) };
  return { x: Math.round(area.x + (area.width - size.width) / 2), y: Math.round(area.y), ...size };
}

const around = (a: Area, b: Area): Area => {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

const isIn = (inner: Area, outer: Area) => {
  const all = around(inner, outer);
  return all.width <= outer.width + OVER && all.height <= outer.height + OVER;
};

/** The part of the screen that a rectangle covers, from 0 to 1. Null: none of it, or not one that can be used. */
function partOf(rect: Area, screen: Area): ScreenPart | null {
  const [left, top] = [Math.max(rect.x, screen.x), Math.max(rect.y, screen.y)];
  const width = Math.min(rect.x + rect.width, screen.x + screen.width) - left;
  const height = Math.min(rect.y + rect.height, screen.y + screen.height) - top;
  if (width < 1 || height < 1) return null;
  return {
    x: (left - screen.x) / screen.width,
    y: (top - screen.y) / screen.height,
    width: width / screen.width,
    height: height / screen.height,
  };
}

/**
 * The window in front, for a phone that controls this computer: it gets the shape of the phone's page, on the main
 * display, and the page is told where it is. So does each other that comes to the front. At the end they all go back to
 * where they were, as large as they were.
 */
export class PhoneWindow {
  readonly #programs: PhonePrograms;
  /** Where the windows were, by their number. */
  readonly #before = new Map<number, Area>();
  /** The shape each has got. */
  readonly #shapes = new Map<number, Size>();
  #child: Bun.Subprocess<"pipe", "pipe", "ignore"> | undefined;
  #size: Size | undefined;
  #tell: Tell | undefined;
  #told: string | undefined;
  #front: Front | undefined;
  /** The last window that was given a shape: what opens inside it is a part of it. */
  #main: { window: number; app: number | undefined; frame: Area } | undefined;
  #moves = 0;
  #moving: Promise<void> = Promise.resolve();
  #ending: Promise<void> = Promise.resolve();
  #away: Timer | undefined;

  constructor(programs: PhonePrograms) {
    this.#programs = programs;
  }

  /** `tell` hears where the window is, and null while there is none to show. */
  fit(size: Size, tell: Tell): void {
    clearTimeout(this.#away);
    if (tell !== this.#tell) this.#told = undefined;
    this.#size = size;
    this.#tell = tell;
    if (this.#front) return this.#look(this.#front);
    void this.#ending.then(() => {
      if (this.#tell && !this.#child) this.#start();
    });
  }

  /** The page of `tell` is gone, but may be there again in a moment. */
  leave(tell: Tell): void {
    if (this.#tell !== tell) return;
    clearTimeout(this.#away);
    this.#away = setTimeout(() => void this.end(), AWAY_MS);
  }

  /** Resolves when all windows are back. */
  end(): Promise<void> {
    clearTimeout(this.#away);
    this.#tell = undefined;
    this.#told = undefined;
    this.#front = undefined;
    this.#main = undefined;
    // It ends with its input, so also when this program is killed.
    void this.#child?.stdin.end();
    this.#child = undefined;
    this.#ending = Promise.all([this.#ending, this.#moving]).then(async () => {
      const before = [...this.#before];
      this.#before.clear();
      this.#shapes.clear();
      await Promise.all(before.map(([window, area]) => this.#put(window, area)));
    });
    return this.#ending;
  }

  #start(): void {
    const child = Bun.spawn([this.#programs.front], { stdin: "pipe", stdout: "pipe", stderr: "ignore" });
    this.#child = child;
    const decoder = new TextDecoder();
    let rest = "";
    const hear = (bytes: Uint8Array) => {
      const lines = (rest + decoder.decode(bytes, { stream: true })).split("\n");
      rest = lines.pop()!;
      if (this.#child === child) for (const line of lines) this.#look(JSON.parse(line) as Front);
    };
    void child.stdout.pipeTo(new WritableStream({ write: hear })).catch(() => {});
  }

  #look(front: Front): void {
    this.#front = front;
    const { window, app, frame } = front;
    if (window !== undefined && frame && !this.#isPart(front)) {
      this.#main = { window, app, frame };
      const [size, has] = [this.#size!, this.#shapes.get(window)];
      // In full screen nothing can move it. On the main display the page shows it as it is.
      if (!front.isFull && (has?.width !== size.width || has.height !== size.height))
        return this.#shape(window, frame, size, front.area);
    }
    this.#say();
  }

  /** A dialog of the window that has the shape, or a sheet on it. */
  #isPart({ window, app, frame }: Front): boolean {
    const main = this.#main;
    return !!main && !!frame && main.window !== window && main.app === app && isIn(frame, main.frame);
  }

  #shape(window: number, from: Area, size: Size, area: Area): void {
    if (!this.#before.has(window)) this.#before.set(window, from);
    this.#shapes.set(window, size);
    this.#moves++;
    this.#moving = this.#moving.then(async () => {
      if (this.#tell) {
        await this.#put(window, placeFor(size, area));
        await Bun.sleep(SEEN_MS);
      }
      this.#moves--;
      this.#say();
    });
  }

  /** Not while a window is on its way: the page would show each step. */
  #say(): void {
    const front = this.#front;
    if (!this.#tell || !front || this.#moves > 0) return;
    // What a dialog is part of is still there, and as large.
    const { window, frame } = (this.#isPart(front) ? this.#main : front) ?? {};
    const at = frame && partOf(frame, front.screen);
    const menu = (front.menu && partOf(front.menu, front.screen)) ?? undefined;
    const now = window !== undefined && at ? { window, at, menu } : null;
    const told = JSON.stringify(now);
    if (told === this.#told) return;
    this.#told = told;
    this.#tell(now);
  }

  /** A window that cannot be moved, or has no other size, stays as it is. */
  async #put(window: number, { x, y, width, height }: Area): Promise<void> {
    const which = ["--window-id", `w-${window}`];
    for (const command of [
      ["move-window", ...which, `--x=${x}`, `--y=${y}`],
      ["resize-window", ...which, "--width", String(width), "--height", String(height)],
    ])
      await answerOf([...this.#programs.hands, ...command], process.env, MOVE_MS);
  }
}
