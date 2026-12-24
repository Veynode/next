import { packFrame, readFrame } from "@veynode/protocol";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { isWindows } from "../programs";
import type { Grid, Watching } from "./terminal";
import { addressOf, HOST_VERSION, type HostMessage, type HostRequest, meetingPlace } from "./terminal-host";

const START_MS = 10_000;
const TRY_MS = 25;
/** A host that was lost sooner than this would only be lost again. */
const SHORTEST_MS = 2000;
/** One that was killed leaves its port behind, and whoever has that now may say nothing. */
const HELLO_MS = 3000;

/** A page that shows a terminal. */
type Watch = Grid & { terminal: string; cwd: string; send: (output: Uint8Array) => void };
type Reply = Extract<HostMessage, { id: number }>;

/** The terminals of this node, which run in a process of their own: see terminal-host.ts. */
export class TerminalClient {
  readonly #path: string;
  readonly #command: string[];
  readonly #onEnded = new Map<string, (ended: boolean) => void>();
  readonly #watches = new Map<number, Watch>();
  readonly #asked = new Map<number, { resolve: (reply: Reply) => void; reject: (error: Error) => void }>();
  #connecting: Promise<WebSocket> | undefined;
  #socket: WebSocket | undefined;
  #last = 0;
  #closed = false;

  /** `command`: what starts the host. It gets the path where they meet as well. */
  constructor(home: string, command: string[], place = meetingPlace(isWindows)) {
    this.#path = join(home, place);
    this.#command = command;
  }

  /** `onEnded`: whether its shell ended as soon as it had started, whenever that is known. */
  get(terminal: string, cwd: string, onEnded: (ended: boolean) => void) {
    this.#onEnded.set(terminal, onEnded);
    return {
      /** `opened` fails when there is no shell to show. */
      watch: (after: number, grid: Grid, send: Watch["send"]): { watching: Watching; opened: Promise<void> } => {
        const channel = ++this.#last;
        const watch: Watch = { ...grid, terminal, cwd, send };
        this.#watches.set(channel, watch);
        return {
          opened: this.#open(channel, watch, after),
          watching: {
            type: (bytes) => void this.#socket?.send(packFrame(channel, bytes)),
            resize: (size) => {
              Object.assign(watch, size);
              this.#tell({ do: "resize", channel, ...size });
            },
            ack: (bytes) => this.#tell({ do: "ack", channel, bytes }),
            leave: () => {
              this.#watches.delete(channel);
              this.#tell({ do: "leave", channel });
            },
          },
        };
      },
      restart: async () => {
        await this.#ask({ do: "restart", terminal, cwd });
        onEnded(false);
      },
      /** What it printed. Undefined while no page has shown it, so there is no shell. */
      read: async (): Promise<string | undefined> => {
        if (!this.#connecting && !existsSync(this.#path)) return undefined;
        const { output } = await this.#ask({ do: "read", terminal });
        // A host that was started before there was this request.
        if (output === undefined) throw new Error("This terminal is from an older Veynode, and cannot be read");
        return output ?? undefined;
      },
      /** The place at which something in it asked for what it does not show, and waits for it. */
      asksAt: () => this.asksAt(terminal),
      /** Whether its shell waits for a command. Undefined: a host from before there was this request cannot tell. */
      isAtPrompt: async (): Promise<boolean | undefined> => {
        const { reader } = await this.#ask({ do: "reader", terminal });
        return typeof reader === "number" ? isInFront(reader) : reader === null ? false : undefined;
      },
      /** Types a secret for what asked at that place. False: it does not wait for it any more. */
      enter: async (secret: string, askedAt: number): Promise<boolean> =>
        (await this.#ask({ do: "enter", terminal, secret, askedAt })).entered === true,
    };
  }

  /** See `get`. It fails when the terminals here take no secrets at all, whichever is asked about. */
  async asksAt(terminal: string): Promise<number | undefined> {
    if (!this.#connecting && !existsSync(this.#path)) return undefined;
    const { askedAt } = await this.#ask({ do: "asks", terminal });
    if (askedAt === undefined)
      throw new Error("The terminals here are from an older Veynode, and take no secret until they are all closed");
    return askedAt ?? undefined;
  }

  /** Closes the terminal, also one that this node has not shown. */
  end(terminal: string): void {
    this.#onEnded.delete(terminal);
    void this.#ifThere({ do: "end", terminal });
  }

  /** Ends all but these: their tabs went while no node was there to say so. */
  async keep(terminals: string[]): Promise<void> {
    await this.#ifThere({ do: "keep", terminals });
  }

  /** The node stops. The terminals go on. */
  close(): void {
    this.#closed = true;
    this.#socket?.close();
  }

  async #open(channel: number, watch: Watch, after: number): Promise<void> {
    await this.#connect();
    // It left meanwhile.
    if (this.#watches.get(channel) !== watch) return;
    const { terminal, cwd, cols, rows } = watch;
    const { ended = false } = await this.#ask({ do: "watch", channel, terminal, cwd, after, cols, rows });
    this.#onEnded.get(terminal)?.(ended);
  }

  /** No host is started only to be told that something is over. */
  async #ifThere(request: HostRequest): Promise<void> {
    if (this.#connecting || existsSync(this.#path)) await this.#ask(request).catch(() => {});
  }

  #tell(request: HostRequest): void {
    this.#socket?.send(JSON.stringify(request));
  }

  async #ask(request: HostRequest): Promise<Reply> {
    const socket = this.#socket ?? (await this.#connect());
    const id = ++this.#last;
    return new Promise((resolve, reject) => {
      this.#asked.set(id, { resolve, reject });
      socket.send(JSON.stringify({ ...request, id }));
    });
  }

  #connect(): Promise<WebSocket> {
    this.#connecting ??= this.#reachOrStart().then(
      (socket) => this.#use(socket),
      (error: Error) => {
        this.#connecting = undefined;
        throw error;
      },
    );
    return this.#connecting;
  }

  async #reachOrStart(): Promise<WebSocket> {
    const there = existsSync(this.#path) && (await reach(this.#path));
    if (there) return there;
    const [program, ...args] = this.#command;
    if (!program) throw new Error("Terminals cannot be started here");
    const host = Bun.spawn([program, ...args, this.#path], {
      cwd: "/",
      env: process.env,
      stdio: ["ignore", "ignore", "ignore"],
      // It leads a session of its own: what ends the node does not end it.
      detached: true,
    });
    host.unref();
    for (const until = Date.now() + START_MS; Date.now() < until && host.exitCode === null; await Bun.sleep(TRY_MS)) {
      const socket = existsSync(this.#path) && (await reach(this.#path));
      if (socket) return socket;
    }
    host.kill();
    throw new Error("The terminals could not be started");
  }

  #use(socket: WebSocket): WebSocket {
    const since = performance.now();
    this.#socket = socket;
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (typeof data !== "string") {
        const { channel, payload } = readFrame(new Uint8Array(data));
        return this.#watches.get(channel)?.send(payload);
      }
      const message = JSON.parse(data) as HostMessage;
      if ("id" in message) {
        const asked = this.#asked.get(message.id);
        this.#asked.delete(message.id);
        if (message.error === undefined) asked?.resolve(message);
        else asked?.reject(new Error(message.error));
      } else if ("ended" in message) this.#onEnded.get(message.ended)?.(true);
    };
    socket.onclose = () => {
      this.#socket = undefined;
      this.#connecting = undefined;
      for (const { reject } of this.#asked.values()) reject(new Error("The terminals have stopped"));
      this.#asked.clear();
      if (this.#closed || performance.now() - since < SHORTEST_MS) return;
      // The shells went with it. Those that someone looks at start again.
      for (const [channel, watch] of this.#watches) this.#open(channel, watch, 0).catch(() => {});
    };
    if (this.#closed) socket.close();
    return socket;
  }
}

/** Whether it is this program that its terminal listens to, and not one that it has started. */
async function isInFront(pid: number): Promise<boolean> {
  // The host has looked for that already.
  if (isWindows) return true;
  const ps = Bun.spawn(["ps", "-o", "tpgid=", "-p", String(pid)], { stdin: "ignore", stderr: "ignore" });
  return Number(await new Response(ps.stdout).text()) === pid;
}

/** Nothing if no host answers. One of another version is ended first. */
async function reach(path: string): Promise<WebSocket | undefined> {
  let address: string;
  try {
    address = addressOf(path);
  } catch {
    return undefined;
  }
  const socket = new WebSocket(address);
  socket.binaryType = "arraybuffer";
  const gone = new Promise<undefined>((resolve) => (socket.onclose = () => resolve(undefined)));
  const hello = new Promise<string>((resolve) => (socket.onmessage = ({ data }) => resolve(String(data))));
  const late = setTimeout(() => socket.close(), HELLO_MS);
  const said = await Promise.race([hello, gone]);
  clearTimeout(late);
  if (said === undefined) return undefined;
  if ((JSON.parse(said) as { version?: number }).version === HOST_VERSION) return socket;
  socket.send(JSON.stringify({ do: "stop" } satisfies HostRequest));
  return gone;
}
