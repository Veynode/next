import type { DesktopPicture, DesktopShown, DesktopWindow } from "@veynode/protocol";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";

import { isWindows, keepPrivate, ofWindows } from "../programs";
import { onceFreeSync } from "../store/held";
import { listDisplays } from "./displays";
import { isSpeech, Speech } from "./speech";
import type { Watching } from "./terminal";
import { listWindows, pictureOfScreen, pictureOfWindow } from "./windows";

/** An engine nobody watches this long is stopped, and the computer stops recording its screen. */
const IDLE_MS = 30_000;
const START_MS = 8_000;
/**
 * So long a page still has the control after its stream has ended by itself, for it asks for the next one. It hears of
 * the end only after the pictures that were on their way, which on a slow line takes some seconds.
 */
const AWAY_MS = 15_000;
/** Who watches an agent sees a display at least this long before it is another one: each begins a new stream. */
const STAY_MS = 5_000;
/** Pages that ask for a picture of the screen within this get the same one. */
const SAME_MS = 5_000;
/** The longer side of that picture, in px. Sharp enough for a card on any screen, and less than 100 KB. */
const PICTURE = 800;
/** Of screen-relay, which may sign in another way in the next one. */
const VERSION = "0.2.0";
/** So many pages an engine shows the screen to. */
const MOST_PAGES = 4;
const PROGRAM = isWindows ? "relay-engine.exe" : "relay-engine";
/**
 * The engine's connection ends here, and the line to the page only begins. On Linux it would measure the one, take it for
 * the other, and wait after every few pictures. Behind a "proxy" it goes by what the page confirms, as on a Mac. Then it
 * would begin with 8 Mbit/s: a long line does not carry that at first, the pictures come late, and at 3 s it ends the
 * connection. With less it may stay less sharp while things move, on a computer that is slow to encode.
 */
const FOR_THE_LINE = process.platform === "linux" ? ["--behind-tls-proxy", "--bitrate-start", "2500000"] : [];

type Engine = { port: number; token: string };
type Page = {
  send: (message: Uint8Array) => void;
  closed: (taken: boolean) => void;
};
/** `displays`: the program that knows them. `hands`: how agent-desktop is started, which takes pictures of windows. */
type Programs = { displays?: string; hands: string[] };

/** screen-relay closes a connection with this code when another one has taken the control. */
const TAKEN = 4001;

/**
 * The engine the person put into Veynode's folder, the one that came with Veynode (`own`: the folder it is in), or the
 * one `screen-relay install` has built, of the version Veynode can speak with.
 */
export function findEngine(home: string, own?: string): string | undefined {
  const built = join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "screen-relay", "engine");
  const versions = (existsSync(built) ? readdirSync(built) : [])
    .filter((version) => Bun.semver.satisfies(version, `~${VERSION}`))
    .sort(Bun.semver.order)
    .reverse();
  return [
    join(home, "screen-relay"),
    ...(own === undefined ? [] : [own]),
    ...versions.map((version) => join(built, version)),
  ]
    .map((folder) => join(folder, PROGRAM))
    .find((file) => existsSync(file));
}

/**
 * The screen of this computer, which screen-relay's engine records, encodes and controls. It listens on the loopback
 * address with a token of its own. What it says goes to the page as it is, and the other way.
 */
export class Desktop {
  readonly #home: string;
  readonly #find: () => string | undefined;
  readonly #holder: string[];
  readonly #sockets = new Set<WebSocket>();
  /** Those whose mouse and keys count. */
  readonly #hands = new Set<WebSocket>();
  /** Who took the control last, until it leaves. */
  #last: Watching | undefined;
  /** That one, while it is waited for: its stream has ended. */
  #away: { watching: Watching; timer: Timer } | undefined;
  /** Of those that control it. */
  readonly #controls = new Set<Watching>();
  /** How agent-desktop is started, where it can take pictures of windows. */
  readonly #looker: string[] | undefined;
  /** The program that knows the displays. */
  readonly #displays: string | undefined;
  /** The one the engine shows, where there are some to choose from. */
  #display: string | undefined;
  /** Those whose engine was ended for another display. */
  readonly #turned = new WeakSet<WebSocket>();
  /** The last picture of the screen. */
  #picture: { at: number; taken: Promise<DesktopPicture> } | undefined;
  #engine: Promise<Engine> | undefined;
  #process: Bun.Subprocess | undefined;
  #idle: Timer | undefined;
  #isOver = false;
  /** When it went to another display after an agent, and when it looks again whether to. */
  #followed = -STAY_MS;
  #following: Timer | undefined;
  /** The display with the window that an agent uses, if one does. */
  agentsDisplay: (() => Promise<string | undefined>) | undefined;

  /** `holder`: the program with the permissions of macOS, which starts the engine. */
  constructor(home: string, find = () => findEngine(home), holder?: string, programs?: Programs) {
    this.#home = home;
    this.#find = find;
    this.#holder = holder === undefined ? [] : [holder];
    this.#displays = programs?.displays;
    this.#looker = programs?.hands;
  }

  /** Whether somebody has taken over the screen from a page. */
  get isControlled(): boolean {
    return this.#hands.size > 0 || this.#away !== undefined;
  }

  /** The agent may be on another display now: those who only watch go there with it. */
  follow(): void {
    if (this.#following || !this.#isFree || this.#sockets.size === 0) return;
    const wait = Math.max(this.#followed + STAY_MS - performance.now(), 0);
    this.#following = setTimeout(async () => {
      const display = await this.#whereAgentIs();
      this.#following = undefined;
      if (display === undefined || display === this.#display || !this.#isFree || this.#sockets.size === 0) return;
      const displays = await listDisplays(this.#displays);
      if (!displays.some(({ id }) => id === display) || !this.#isFree || !this.#engine) return;
      this.#followed = performance.now();
      this.#turnTo(display);
    }, wait);
  }

  /** Puts this into the clipboard, or gives the text that is there. Only for who controls the screen. */
  async clipboard(watching: Watching, text?: string): Promise<string> {
    if (!this.#engine || !this.#controls.has(watching)) throw new Error("Another page has the control");
    const { port, token } = await this.#engine;
    const answer = await fetch(`http://127.0.0.1:${port}/clipboard`, {
      headers: { authorization: `Bearer ${token}` },
      ...(text === undefined ? {} : { method: "POST", body: text }),
    });
    if (!answer.ok) throw new Error("The clipboard of that computer cannot be used");
    return text ?? ((await answer.json()) as { text: string }).text;
  }

  /** The windows on the screen, for a picture of one. */
  windows(): Promise<DesktopWindow[]> {
    return listWindows(this.#eyes());
  }

  capture(window: string): Promise<DesktopPicture> {
    return pictureOfWindow(this.#eyes(), window);
  }

  /** The main display, small: for a page that only says which computers there are. */
  async picture(): Promise<DesktopPicture> {
    const now = Date.now();
    if (!this.#picture || now - this.#picture.at > SAME_MS)
      this.#picture = { at: now, taken: pictureOfScreen(this.#eyes(), PICTURE) };
    return this.#picture.taken;
  }

  /**
   * `opened` fails when there is nothing to see. `sound`: the form in which it comes, if it is to come. `after`: what the
   * same page had before, which has ended. Then it does not take the control from another one, and neither does one to
   * which the control `comesBack` without the person asking for it.
   */
  watch(
    control: boolean,
    page: Page,
    how: {
      sound?: "opus" | "pcm" | undefined;
      display?: string | undefined;
      after?: Watching | undefined;
      comesBack?: boolean | undefined;
    } = {},
  ): { watching: Watching; opened: Promise<Omit<DesktopShown, "system">> } {
    const { sound, display, after, comesBack = false } = how;
    const isTooLate = control && (after !== undefined || comesBack) && this.#last !== undefined && this.#last !== after;
    let socket: WebSocket | undefined;
    let left = false;
    const open = async (): Promise<Omit<DesktopShown, "system">> => {
      if (isTooLate) {
        page.closed(true);
        throw new Error("Another page has the control");
      }
      const displays = await listDisplays(this.#displays);
      if (left) return { displays, display: this.#display };
      const [main] = displays;
      const agents = !control && displays.length > 1 && this.#isFree ? await this.#whereAgentIs() : undefined;
      if (left) return { displays, display: this.#display };
      const wanted = displays.find(({ id }) => id === (agents ?? display))?.id;
      // Who only watches sees what is shown or where the agent is, and does not change it for the one that controls it.
      const chooses = control || (agents !== undefined && this.#isFree);
      if (this.#engine && chooses && wanted !== undefined && wanted !== this.#display) this.#turnTo(wanted);
      if (!this.#engine) this.#display = wanted ?? main?.id;
      clearTimeout(this.#idle);
      // Started a moment later: one that fails at once clears `#engine` before it is set, and would be kept for good.
      const { port, token } = await (this.#engine ??= Promise.resolve().then(() => this.#start()));
      const shown = { displays, display: this.#display, windows: this.#looker !== undefined };
      if (left) {
        this.#rest();
        return shown;
      }
      const flags = [control ? "take=1" : "view=1", ...(sound ? [`audio=${sound === "pcm" ? "pcm" : 1}`] : [])];
      const one = new WebSocket(`ws://127.0.0.1:${port}/stream?${flags.join("&")}`, ["nsl1", `bearer.${token}`]);
      one.binaryType = "arraybuffer";
      socket = one;
      this.#sockets.add(one);
      // The end of the engine before may have started it meanwhile.
      clearTimeout(this.#idle);
      await new Promise<void>((resolve, reject) => {
        let shown = false;
        one.onopen = () => {
          shown = true;
          if (control) {
            this.#hands.add(one);
            this.#endWait();
          }
          resolve();
        };
        one.onmessage = ({ data }) => void (data instanceof ArrayBuffer && page.send(new Uint8Array(data)));
        one.onclose = ({ code }) => {
          this.#sockets.delete(one);
          this.#hands.delete(one);
          const isTaken = code === TAKEN || this.#turned.has(one);
          if (shown && !isTaken && this.#last === watching)
            this.#away = { watching, timer: setTimeout(() => this.#endWait(), AWAY_MS) };
          else this.#controls.delete(watching);
          this.#rest();
          const isFull = this.#sockets.size >= MOST_PAGES;
          reject(new Error(`The screen cannot be shown${isFull ? ": too many pages show it already" : ""}`));
          // One that never opened has its error as the answer.
          if (shown && !left) page.closed(isTaken);
        };
      });
      return shown;
    };
    const pass = (message: Uint8Array<ArrayBuffer>) =>
      void (socket?.readyState === WebSocket.OPEN && socket.send(message));
    const speech = new Speech(pass);
    const watching: Watching = {
      type: (message) => {
        const own = new Uint8Array(message);
        if (isSpeech(own)) speech.add(own);
        else pass(own);
      },
      // A page says by itself which pictures it has drawn, and the screen keeps its size.
      ack: () => {},
      resize: () => {},
      leave: () => {
        left = true;
        speech.end();
        this.#controls.delete(watching);
        if (this.#last === watching) {
          // One that went before it had the control has not taken it from the one that has it, or is waited for.
          this.#last = [...this.#controls].at(-1);
          if (!this.#last) this.#endWait();
        }
        socket?.close();
      },
    };
    if (control && !isTooLate) {
      this.#last = watching;
      this.#controls.add(watching);
    }
    return { opened: open(), watching };
  }

  stop(): void {
    // A page may have asked just before, and its displays are still being listed.
    this.#isOver = true;
    clearTimeout(this.#following);
    this.#stopEngine();
  }

  /** Nobody controls it, or is about to. */
  get #isFree(): boolean {
    return this.#controls.size === 0 && !this.isControlled;
  }

  async #whereAgentIs(): Promise<string | undefined> {
    return await this.agentsDisplay?.().catch(() => undefined);
  }

  /** Ends the engine, which shows one display only. The pages ask for the next stream, and that one shows this. */
  #turnTo(display: string): void {
    for (const other of this.#sockets) this.#turned.add(other);
    this.#stopEngine();
    this.#display = display;
  }

  #eyes(): string[] {
    if (!this.#looker) throw new Error("The computer cannot show its windows one by one");
    return this.#looker;
  }

  /** It has come back, or somebody else has the control now, or nobody. */
  #endWait(): void {
    if (!this.#away) return;
    const { watching, timer } = this.#away;
    clearTimeout(timer);
    this.#away = undefined;
    this.#controls.delete(watching);
  }

  #stopEngine(): void {
    clearTimeout(this.#idle);
    this.#engine = undefined;
    this.#process?.kill();
    this.#process = undefined;
  }

  #rest(): void {
    clearTimeout(this.#idle);
    if (this.#sockets.size === 0) this.#idle = setTimeout(() => this.#stopEngine(), IDLE_MS);
  }

  async #start(): Promise<Engine> {
    let said = "";
    let child: Bun.Subprocess | undefined;
    try {
      if (this.#isOver) throw new Error("Veynode ends there");
      const program = this.#find();
      if (!program)
        throw new Error(
          `Remote desktop needs screen-relay. Run there: npm install -g screen-relay@${VERSION} && screen-relay install`,
        );
      const token = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
      const folder = join(this.#home, "desktop");
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const tokenFile = join(folder, "token");
      const pidFile = join(folder, "pid");
      // The engine takes no token that others could read. Before all else, as what was left there may be closed to us.
      keepPrivate(folder);
      endLeft(tokenFile, pidFile);
      for (const file of [tokenFile, pidFile]) onceFreeSync(() => rmSync(file, { force: true }));
      writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 });
      // It does not start without a page of its own, which nobody opens here.
      for (const name of ["index.html", "viewer.js"]) writeFileSync(join(folder, name), "");
      const port = freePort();
      // On Windows it does not read each letter there may be in the name of a person's folder: it gets none to read.
      const at = (path: string) => (isWindows ? relative(folder, path) || "." : path);
      const started = Bun.spawn(
        [
          ...[...this.#holder, program, "--bind", "127.0.0.1", "--port", String(port), "--token-file", at(tokenFile)],
          ...["--viewer-dir", at(folder), "--audio-attached", ...FOR_THE_LINE],
          ...(this.#display === undefined ? [] : ["--output", this.#display]),
        ],
        {
          ...(isWindows && { cwd: folder }),
          stdin: "ignore",
          stdout: "ignore",
          stderr: "pipe",
          windowsHide: true,
          onExit: (ended) => {
            if (this.#process !== ended) return;
            this.#process = undefined;
            this.#engine = undefined;
          },
        },
      );
      child = started;
      if (isWindows) writeFileSync(pidFile, String(started.pid));
      this.#process = started;
      const decoder = new TextDecoder();
      const hear = (bytes: Uint8Array) => void (said = (said + decoder.decode(bytes)).slice(-1000));
      void started.stderr.pipeTo(new WritableStream({ write: hear })).catch(() => {});
      const late = Date.now() + START_MS;
      while (!(await answers(port))) {
        const hasEnded = started.exitCode !== null || started.signalCode !== null;
        if (hasEnded || Date.now() > late) throw new Error("The screen cannot be recorded");
        await Bun.sleep(50);
      }
      return { port, token };
    } catch (error) {
      // Then the engine there is now is not this one, and goes on.
      if (child && this.#engine && this.#process !== child)
        throw new Error("Another page has chosen another display", { cause: error });
      this.#stopEngine();
      // The first line says what is missing, such as a permission, and the last one only that it gave up.
      const why = said.trim().split("\n")[0];
      throw why ? new Error(why, { cause: error }) : error;
    }
  }
}

/**
 * A node that was killed could not end its engine. The file with the token, which is only ours, tells which that is. On
 * Windows its number does: another program may have that by now, but no other engine.
 */
function endLeft(tokenFile: string, pidFile: string): void {
  if (isWindows) {
    if (!existsSync(pidFile)) return;
    const which = [`PID eq ${readFileSync(pidFile, "utf8")}`, `IMAGENAME eq ${PROGRAM}`];
    Bun.spawnSync([ofWindows("taskkill.exe"), "/F", ...which.flatMap((one) => ["/FI", one])], {
      stdio: ["ignore", "ignore", "ignore"],
      windowsHide: true,
    });
    return;
  }
  if (!Bun.which("pkill")) return;
  Bun.spawnSync(["pkill", "-f", "--", `--token-file ${tokenFile.replace(/[^\w/]/g, "\\$&")}`]);
}

export function freePort(): number {
  const server = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const { port } = server;
  server.stop(true);
  return port;
}

const answers = (port: number) =>
  Bun.connect({ hostname: "127.0.0.1", port, socket: { data() {} } }).then(
    (socket) => {
      socket.end();
      return true;
    },
    () => false,
  );
