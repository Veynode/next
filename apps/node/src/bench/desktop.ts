import type { DesktopPicture, DesktopShown, DesktopWindow, ScreenWindow } from "@veynode/protocol";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { listDisplays } from "./displays";
import { type PhonePrograms, PhoneWindow } from "./phone-window";
import type { Watching } from "./terminal";
import { listWindows, pictureOfScreen, pictureOfWindow } from "./windows";

/** An engine nobody watches this long is stopped, and the computer stops recording its screen. */
const IDLE_MS = 30_000;
const START_MS = 8_000;
/** Pages that ask for a picture of the screen within this get the same one. */
const SAME_MS = 5_000;
const PROGRAM = process.platform === "win32" ? "relay-engine.exe" : "relay-engine";

type Engine = { port: number; token: string };
type Page = {
  send: (message: Uint8Array) => void;
  closed: (taken: boolean) => void;
  /** Where the window is that a phone shows. */
  window?: (window: ScreenWindow | null) => void;
};

/** screen-relay closes a connection with this code when another one has taken the control. */
const TAKEN = 4001;

/**
 * The engine the person put into Veynode's folder, the one that came with Veynode (`own`: the folder it is in), or the
 * one `screen-relay install` has built.
 */
export function findEngine(home: string, own?: string): string | undefined {
  const built = join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "screen-relay", "engine");
  const versions = existsSync(built) ? readdirSync(built).sort(Bun.semver.order).reverse() : [];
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
  /** Those that control it, by what they were given for it. */
  readonly #controls = new Map<Watching, (window: ScreenWindow | null) => void>();
  readonly #phone: PhoneWindow | undefined;
  /** How agent-desktop is started, where it can take pictures of windows. */
  readonly #looker: string[] | undefined;
  /** The program that knows the displays. */
  readonly #front: string | undefined;
  /** The one the engine shows, where there are some to choose from. */
  #display: string | undefined;
  /** Those whose engine was ended for another display. */
  readonly #turned = new WeakSet<WebSocket>();
  /** The last picture of the screen, by its size. */
  #picture: { at: number; most: number; taken: Promise<DesktopPicture> } | undefined;
  #engine: Promise<Engine> | undefined;
  #process: Bun.Subprocess | undefined;
  #idle: Timer | undefined;

  /**
   * `holder`: the program with the permissions of macOS, which starts the engine. `programs`: with `hands` there are
   * pictures of single windows, and with `front` too a phone can have one in its shape.
   */
  constructor(home: string, find = () => findEngine(home), holder?: string, programs?: Partial<PhonePrograms>) {
    this.#home = home;
    this.#find = find;
    this.#holder = holder === undefined ? [] : [holder];
    const { front, hands } = programs ?? {};
    this.#front = front;
    this.#looker = hands;
    if (front !== undefined && hands) this.#phone = new PhoneWindow({ front, hands });
  }

  /** Whether somebody has taken over the screen from a page. */
  get isControlled(): boolean {
    return this.#hands.size > 0;
  }

  /** Gives the window in front the shape of the page that controls the screen. Null: as it was. */
  async fit(watching: Watching, size: { width: number; height: number } | null): Promise<void> {
    const tell = this.#controls.get(watching);
    if (!this.#phone || !tell) return;
    if (size) this.#phone.fit(size, tell);
    else await this.#phone.end();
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
  async picture(most: number): Promise<DesktopPicture> {
    const now = Date.now();
    if (this.#picture?.most !== most || now - this.#picture.at > SAME_MS)
      this.#picture = { at: now, most, taken: pictureOfScreen(this.#eyes(), most) };
    return this.#picture.taken;
  }

  /** `opened` fails when there is nothing to see. `sound`: the form in which it comes, if it is to come. */
  watch(
    control: boolean,
    page: Page,
    { sound, display }: { sound?: "opus" | "pcm" | undefined; display?: string | undefined } = {},
  ): { watching: Watching; opened: Promise<DesktopShown> } {
    let socket: WebSocket | undefined;
    let left = false;
    const open = async (): Promise<DesktopShown> => {
      const displays = await listDisplays(this.#front);
      const [main] = displays;
      const wanted = displays.find(({ id }) => id === display)?.id;
      // Who only watches sees what is shown, and does not change it for the one that controls it.
      if (this.#engine && control && wanted !== undefined && wanted !== this.#display) {
        for (const other of this.#sockets) this.#turned.add(other);
        this.#stopEngine();
      }
      if (!this.#engine) this.#display = wanted ?? main?.id;
      clearTimeout(this.#idle);
      // Started a moment later: one that fails at once clears `#engine` before it is set, and would be kept for good.
      const { port, token } = await (this.#engine ??= Promise.resolve().then(() => this.#start()));
      // A phone's window is on the main one.
      const fits = this.#phone !== undefined && this.#display === main?.id;
      const shown = { fits, displays, display: this.#display, windows: this.#looker !== undefined };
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
          if (control) this.#hands.add(one);
          resolve();
        };
        one.onmessage = ({ data }) => void (data instanceof ArrayBuffer && page.send(new Uint8Array(data)));
        one.onclose = ({ code }) => {
          this.#sockets.delete(one);
          this.#hands.delete(one);
          this.#release(watching);
          this.#rest();
          reject(new Error("The screen cannot be shown: too many pages show it already"));
          // One that never opened has its error as the answer.
          if (shown && !left) page.closed(code === TAKEN || this.#turned.has(one));
        };
      });
      return shown;
    };
    const watching: Watching = {
      type: (message) => void (socket?.readyState === WebSocket.OPEN && socket.send(new Uint8Array(message))),
      // A page says by itself which pictures it has drawn, and the screen keeps its size.
      ack: () => {},
      resize: () => {},
      leave: () => {
        left = true;
        this.#release(watching);
        socket?.close();
      },
    };
    if (control) this.#controls.set(watching, (window) => page.window?.(window));
    return { opened: open(), watching };
  }

  /** Resolves when the windows are back that a phone had. */
  async stop(): Promise<void> {
    this.#stopEngine();
    await this.#phone?.end();
  }

  #eyes(): string[] {
    if (!this.#looker) throw new Error("The computer cannot show its windows one by one");
    return this.#looker;
  }

  /** It has not the control any more. */
  #release(watching: Watching): void {
    const tell = this.#controls.get(watching);
    if (!tell) return;
    this.#controls.delete(watching);
    this.#phone?.leave(tell);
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
      const program = this.#find();
      if (!program)
        throw new Error(
          "Remote desktop needs screen-relay. Run there: npm install -g screen-relay && screen-relay install",
        );
      const token = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
      const folder = join(this.#home, "desktop");
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const tokenFile = join(folder, "token");
      endLeft(tokenFile);
      writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 });
      // It does not start without a page of its own, which nobody opens here.
      for (const name of ["index.html", "viewer.js"]) writeFileSync(join(folder, name), "");
      const port = freePort();
      const started = Bun.spawn(
        [
          ...[...this.#holder, program, "--bind", "127.0.0.1", "--port", String(port), "--token-file", tokenFile],
          ...["--viewer-dir", folder, "--audio-attached"],
          ...(this.#display === undefined ? [] : ["--output", this.#display]),
        ],
        {
          stdin: "ignore",
          stdout: "ignore",
          stderr: "pipe",
          onExit: (ended) => {
            if (this.#process !== ended) return;
            this.#process = undefined;
            this.#engine = undefined;
          },
        },
      );
      child = started;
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

/** A node that was killed could not end its engine. The file with the token, which is only ours, tells which that is. */
function endLeft(tokenFile: string): void {
  if (!Bun.which("pkill")) return;
  Bun.spawnSync(["pkill", "-f", "--", `--token-file ${tokenFile.replace(/[^\w/]/g, "\\$&")}`]);
}

function freePort(): number {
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
