import type { TerminalOutput } from "@veynode/protocol";
import type { Subprocess } from "bun";
import { statSync } from "node:fs";
import { homedir } from "node:os";

import { isWindows, outside, shellCommand } from "../programs";
import { Hidden } from "./hidden";
import { plainText } from "./plain-text";
import { type Grid, Tail } from "./tail";
import { type Reading, readingOf } from "./windows-console";

/** What a page may have on its way to it, not yet dealt with. */
const WINDOW = 256 * 1024;
const MOST_AT_ONCE = 64 * 1024;
/** Programs print a few bytes at a time. They are sent together, as often as a screen is drawn. */
const GATHER_MS = 16;
/** More than this at once is part of a picture, and the rest of it is on its way. Less answers a key: it goes at once. */
const ANSWER_BYTES = 256;
/** A program can say where its picture starts and ends. A page draws nothing while it has only a part of one. */
const PICTURE_START = Buffer.from("\x1b[?2026h");
const PICTURE_END = Buffer.from("\x1b[?2026l");
/** A whole one waits only for what comes right after it, such as the cursor. */
const PICTURE_MS = 2;
/** A shell that ends sooner than this would only end again, so no other starts by itself. */
const SHORTEST_MS = 2000;
/** How long a full-screen program is given to notice that its size changed. */
const NUDGE_MS = 100;

/** Of a terminal's local flags: what is typed is printed, and it comes line by line. */
const ECHO = 0x8;
const LINES = process.platform === "darwin" ? 0x100 : 0x2;
/** Where sudo prints a star for each letter it reads, as a shell does with what it prints itself. */
const SUDO = /^\[sudo\b/;
/**
 * On Windows most programs that ask for a secret read key by key, as one does that has the whole screen. So there the
 * line has to say that it asks.
 */
const ASKS = /(password|passphrase|passcode|token|secret|\bpin\b|\bkey\b).*[:?]\s*\**$/i;
const LAST_LINE = 1024;

export type { Grid };

/** A page that shows the terminal. */
type Watcher = Grid & {
  send: (output: TerminalOutput) => void;
  at: number;
  /** The size it draws it with: that of when this was printed. */
  told: Grid;
  /** Where the terminal was when it came. What was printed before has had its answers. */
  joined: number;
  underway: number;
};

/** What a page can do with a terminal it shows. */
export type Watching = {
  type: (bytes: Uint8Array) => void;
  resize: (grid: Grid) => void;
  ack: (bytes: number) => void;
  leave: () => void;
};

/**
 * A shell in a terminal of its own. It starts with the first page that shows it, and goes on without one. When it ends
 * another starts: at once if a page shows it, or with the next page that does.
 */
export class Terminal {
  readonly #command: string[];
  readonly #cwd: string;
  readonly #onEnd: () => void;
  readonly #shortest: number;
  readonly #watchers = new Set<Watcher>();
  #process: Subprocess | undefined;
  #running = false;
  /** No other starts by itself. */
  #ended = false;
  #startedAt = 0;
  #tail = new Tail(clock());
  #grid: Grid = { cols: 80, rows: 24 };
  /** Who typed last: it sets the size, and its emulator answers the programs. */
  #driver: Watcher | undefined;
  #sending: Timer | undefined;
  #sendingAt = 0;
  #sentAt = 0;
  /** How far it may be sent. */
  #ready = this.#tail.end;
  /** Where a picture starts of which nothing may be sent yet, as it has not ended. */
  #picture: number | undefined;
  #nudge: Timer | undefined;
  /** What was typed in for programs that do not show it. One may print it all the same. */
  readonly #hidden = new Hidden();

  /** `onEnd`: its shell ended as soon as it had started, and it takes `restart` to have another. */
  constructor(cwd: string, onEnd: () => void, command = shellCommand(), shortest = SHORTEST_MS) {
    this.#command = command;
    this.#cwd = cwd;
    this.#onEnd = onEnd;
    this.#shortest = shortest;
  }

  get running(): boolean {
    return this.#running;
  }

  /** Its shell ended as soon as it had started, and no other starts by itself. */
  get ended(): boolean {
    return this.#ended;
  }

  watch(after: number, grid: Grid, send: (output: TerminalOutput) => void): Watching {
    if (!this.#running && !this.#ended) this.#startAgain(grid);
    const watcher: Watcher = { ...grid, send, at: after, told: grid, joined: this.#tail.end, underway: 0 };
    this.#watchers.add(watcher);
    if (this.#watchers.size === 1) this.#follow(watcher);
    // The size, also when there is nothing to show.
    this.#tell(watcher);
    this.#sendSoon();
    return {
      type: (bytes) => {
        if (!this.#running) return;
        this.#follow(watcher);
        this.#process?.terminal?.write(new Uint8Array(bytes));
      },
      resize: ({ cols, rows }) => {
        Object.assign(watcher, { cols, rows });
        if (this.#driver === watcher) this.#follow(watcher);
      },
      ack: (bytes) => {
        watcher.underway -= bytes;
        // It may be behind: each wait would let the tail run away from it.
        this.#send(watcher);
      },
      leave: () => {
        this.#watchers.delete(watcher);
        if (this.#driver !== watcher) return;
        this.#driver = undefined;
        const [other, ...more] = this.#watchers;
        if (other && more.length === 0) this.#follow(other);
      },
    };
  }

  /** All it still has of what was printed. Unlike a page, who reads it neither starts a shell nor sets the size. */
  read(): string {
    const tail = this.#tail;
    return this.#hidden.clean(tail.opening + Buffer.from(tail.read(tail.start, Infinity)).toString());
  }

  /** Where its output ends while a program in it reads what it does not show, such as a password. */
  get asksAt(): number | undefined {
    const reading = this.#reading();
    // Whatever is typed can be read there.
    if (!reading || reading.echo) return undefined;
    const tail = this.#tail;
    // A shell that waits for a command prints itself what is typed, and so do editors.
    if (!reading.lines) {
      const end = Buffer.from(tail.read(Math.max(tail.start, tail.end - LAST_LINE), LAST_LINE)).toString();
      if (!(isWindows ? ASKS : SUDO).test(plainText(end).lines.at(-1) ?? "")) return undefined;
    }
    return tail.end;
  }

  /** The shell, while whoever reads here edits a line itself: it does so at its prompt, and so do full-screen programs. */
  get reader(): number | undefined {
    const reading = this.#reading();
    if (!reading || reading.lines || !reading.alone) return undefined;
    // PowerShell leaves the echo on at its prompt, where it does nothing, and not while it reads a secret itself.
    return (isWindows ? this.asksAt === undefined : !reading.echo) ? this.#process?.pid : undefined;
  }

  /** On Windows: something runs in it, which would be lost with it. */
  get isBusy(): boolean {
    const reading = this.#reading();
    return reading !== undefined && this.reader === undefined;
  }

  /** `alone` is only known on Windows. Undefined: it is closed. */
  #reading(): Reading | undefined {
    const process = this.#process;
    if (!this.#running || !process?.terminal) return undefined;
    if (isWindows) return readingOf(process.pid);
    const flags = process.terminal.localFlags;
    return flags === 0 ? undefined : { echo: (flags & ECHO) !== 0, lines: (flags & LINES) !== 0, alone: true };
  }

  /** Types it for the program that asked at that place. False: that one does not wait for it any more. */
  enter(secret: string, askedAt: number): boolean {
    if (this.asksAt !== askedAt) return false;
    this.#hidden.add(secret);
    this.#process?.terminal?.write(`${secret}\r`);
    return true;
  }

  restart(): void {
    if (!this.#running) this.#startAgain(this.#grid);
  }

  /** Closes the terminal, which hangs up on the shell and on what runs in it. */
  end(): void {
    this.#running = false;
    this.#ended = true;
    clearTimeout(this.#sending);
    clearTimeout(this.#nudge);
    this.#watchers.clear();
    // An older Windows waits with the one until the other is over.
    if (isWindows) this.#process?.kill();
    this.#process?.terminal?.close();
    if (!isWindows) this.#process?.kill("SIGHUP");
  }

  #startAgain(grid: Grid): void {
    // What was left running by the shell before goes with its terminal.
    this.#process?.terminal?.close();
    this.#start(grid);
    this.#tail = new Tail(Math.max(this.#tail.end + 1, clock()), grid);
    this.#ready = this.#tail.end;
    this.#picture = undefined;
    for (const watcher of this.#watchers) watcher.joined = this.#tail.start;
    this.#sendSoon();
  }

  #start({ cols, rows }: Grid): void {
    const process = Bun.spawn(outside(this.#command), {
      // Its tab may have outlived the folder.
      cwd: statSync(this.#cwd, { throwIfNoEntry: false })?.isDirectory() ? this.#cwd : homedir(),
      env: environment(),
      terminal: {
        cols,
        rows,
        data: (_, bytes) => {
          if (this.#process !== process) return;
          this.#printed(bytes);
        },
      },
      onExit: () => {
        if (this.#process !== process || !this.#running) return;
        this.#running = false;
        if (performance.now() - this.#startedAt >= this.#shortest) {
          if (this.#watchers.size === 0) return;
          try {
            return this.#startAgain(this.#grid);
          } catch {
            // Its folder is gone, for one.
          }
        }
        // Its last words may still come: they say why.
        this.#ended = true;
        this.#onEnd();
      },
    });
    this.#process = process;
    this.#grid = { cols, rows };
    this.#running = true;
    this.#ended = false;
    this.#startedAt = performance.now();
  }

  #printed(bytes: Uint8Array): void {
    const before = this.#tail.end;
    this.#tail.append(bytes);
    const started = this.#tail.lastOf(PICTURE_START, before);
    const ended = this.#tail.lastOf(PICTURE_END, before);
    if (ended >= 0) this.#picture = undefined;
    if (started > ended) this.#picture ??= started;
    const isIdle = !this.#sending && performance.now() - this.#sentAt >= GATHER_MS;
    const isAnswer = isIdle && bytes.length <= ANSWER_BYTES && ended < 0 && this.#picture === undefined;
    if (isAnswer || this.#tail.end - this.#ready >= MOST_AT_ONCE) this.#sendAll();
    else this.#sendSoon(ended < 0 ? GATHER_MS : PICTURE_MS);
  }

  /** The terminal gets the size of this page. */
  #follow(watcher: Watcher): void {
    const { cols, rows } = watcher;
    const fits = cols === this.#grid.cols && rows === this.#grid.rows;
    if (fits && this.#driver === watcher) return;
    this.#driver = watcher;
    this.#grid = { cols, rows };
    if (!fits) this.#tail.resize(this.#grid);
    if (!fits && this.#running) this.#process?.terminal?.resize(cols, rows);
    for (const one of this.#watchers) this.#tell(one);
  }

  #tell(
    watcher: Watcher,
    bytes: Uint8Array = new Uint8Array(),
    answers = bytes.length === 0 && watcher === this.#driver,
  ): void {
    // A shell moves up by as many rows as it had printed. In another size these are more, or fewer, and what was
    // printed before would be lost: so a page has the size with each piece, also of what was printed long ago.
    if (bytes.length === 0) watcher.told = this.#sizeAt(watcher.at);
    watcher.underway += bytes.length;
    watcher.send({ position: watcher.at, ...watcher.told, answers, bytes });
  }

  #sendSoon(ms = GATHER_MS): void {
    const at = performance.now() + ms;
    if (this.#sending && this.#sendingAt <= at) return;
    clearTimeout(this.#sending);
    this.#sendingAt = at;
    this.#sending = setTimeout(() => this.#sendAll(), ms);
  }

  /** What is before an unfinished picture goes without it. One that takes longer than that goes in parts. */
  #sendAll(): void {
    clearTimeout(this.#sending);
    this.#sending = undefined;
    this.#sentAt = performance.now();
    const { end } = this.#tail;
    const isBefore = this.#picture !== undefined && this.#picture > this.#ready;
    this.#ready = isBefore ? this.#picture! : end;
    if (!isBefore) this.#picture = undefined;
    for (const watcher of this.#watchers) this.#send(watcher);
    if (this.#ready < end) this.#sendSoon();
  }

  #send(watcher: Watcher): void {
    const tail = this.#tail;
    // It was here in another shell's time, or it is too slow for what is printed: it goes on where the kept part starts.
    if (watcher.at < tail.start || watcher.at > tail.end) {
      watcher.at = tail.start;
      watcher.told = this.#sizeAt(watcher.at);
      this.#tell(watcher, Buffer.from(tail.opening));
      if (tail.torn) this.#redraw();
    }
    while (watcher.at < this.#ready && watcher.underway < WINDOW) {
      const isNew = watcher.at >= watcher.joined;
      const { until: resized, ...size } = tail.sizeAt(watcher.at);
      watcher.told = size;
      const until = Math.min(this.#ready, resized, isNew ? Infinity : watcher.joined);
      const most = Math.min(until, watcher.at + MOST_AT_ONCE);
      // Cut between two pictures: a page that always ends with a part of one would never draw.
      const ended = most < until ? tail.lastOf(PICTURE_END, watcher.at, most) : -1;
      const bytes = tail.read(watcher.at, (ended < 0 ? most : ended + PICTURE_END.length) - watcher.at);
      watcher.at += bytes.length;
      this.#tell(watcher, bytes, isNew && watcher === this.#driver);
    }
    const { cols, rows } = this.#sizeAt(watcher.at);
    if (cols !== watcher.told.cols || rows !== watcher.told.rows) this.#tell(watcher);
  }

  #sizeAt(position: number): Grid {
    const { cols, rows } = this.#tail.sizeAt(position);
    return { cols, rows };
  }

  /** A program draws its whole picture again when the size changes. */
  #redraw(): void {
    if (this.#nudge || !this.#running) return;
    this.#process?.terminal?.resize(this.#grid.cols, this.#grid.rows + 1);
    this.#nudge = setTimeout(() => {
      this.#nudge = undefined;
      this.#process?.terminal?.resize(this.#grid.cols, this.#grid.rows);
    }, NUDGE_MS);
  }
}

/** Where a terminal's positions start. It is later for each, also after the node has restarted. */
const clock = () => Date.now() * 4096;

const environment = () => ({
  // A service has none, and then programs do not print letters outside ASCII.
  LANG: process.platform === "linux" ? "C.UTF-8" : "en_US.UTF-8",
  ...process.env,
  TERM: "xterm-256color",
  COLORTERM: "truecolor",
  // The emulator that draws it, of @wterm/ghostty. Programs go by the name: in a terminal it does not know Claude Code
  // draws its whole picture anew for each line it scrolls, and scrolls by jumps of its own.
  TERM_PROGRAM: "ghostty",
  TERM_PROGRAM_VERSION: "1.3.1",
});
