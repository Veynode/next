import { closeSync } from "node:fs";
import { connect, type NetConnectOpts } from "node:net";

import { ended, isWindows } from "../../programs";

export type Fields = Record<string, unknown>;
type Said = {
  id?: number;
  method?: string;
  params?: Fields;
  result?: Fields;
  error?: { message: string };
  sessionId?: string;
};
export type BrowserEvent = { method: string; params: Fields; sessionId: string | undefined };

/** A browser that does not even answer has this long. */
const START_MS = 20_000;
const END_MS = 3_000;

/** Speaks the Chrome DevTools Protocol with a browser, whichever way that goes there. */
export abstract class BrowserLink {
  readonly #waiting = new Map<number, { resolve: (result: Fields) => void; reject: (error: Error) => void }>();
  readonly #onEvent: (event: BrowserEvent) => void;
  #id = 0;
  isOver = false;

  constructor(onEvent: (event: BrowserEvent) => void) {
    this.#onEvent = onEvent;
  }

  protected abstract put(text: string): void;
  abstract end(): Promise<void>;

  send(method: string, params: Fields = {}, sessionId?: string): Promise<Fields> {
    if (this.isOver) return Promise.reject(new Error("The browser has ended"));
    const id = ++this.#id;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.put(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  /** No answer comes any more. */
  protected finish(): void {
    this.isOver = true;
    for (const { reject } of this.#waiting.values()) reject(new Error("The browser has ended"));
    this.#waiting.clear();
  }

  protected take(text: string): void {
    const { id, method, params = {}, result, error, sessionId } = JSON.parse(text) as Said;
    if (id === undefined) return void (method && this.#onEvent({ method, params, sessionId }));
    const waiting = this.#waiting.get(id);
    this.#waiting.delete(id);
    if (error) waiting?.reject(new Error(error.message));
    else waiting?.resolve(result ?? {});
  }
}

/**
 * One that this node has started, each message with a zero after it. That goes through two pipes that it has as its files
 * 3 and 4: through a port, any program of this computer could.
 */
export class BrowserProcess extends BrowserLink {
  readonly #child: Bun.Subprocess;
  readonly #to: { write: (text: string) => void; end: () => void };
  #said = "";

  /** `onEnd`: it has ended, by `end` or by itself. */
  constructor(command: string[], onEvent: (event: BrowserEvent) => void, onEnd: () => void) {
    super(onEvent);
    // It would be Node.js and no browser with the first one.
    const { ELECTRON_RUN_AS_NODE: _, NODE_OPTIONS: __, ...env } = process.env;
    const child = Bun.spawn(command, {
      env,
      stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"],
      onExit: () => {
        this.#end();
        onEnd();
      },
    });
    this.#child = child;
    const [, , , to, from] = child.stdio as unknown as number[];
    this.#to = writerOf(to!);
    void this.#hear(from!);
    const decoder = new TextDecoder();
    const hear = (bytes: Uint8Array) => void (this.#said = (this.#said + decoder.decode(bytes)).slice(-4000));
    void (child.stderr as ReadableStream<Uint8Array>).pipeTo(new WritableStream({ write: hear })).catch(() => {});
  }

  /** Resolves when it answers. */
  async start(): Promise<void> {
    const late = setTimeout(() => this.#child.kill("SIGKILL"), START_MS);
    try {
      await this.send("Browser.getVersion");
    } catch (error) {
      throw new Error(whyNot(this.#said) ?? "The browser of that computer does not start", { cause: error });
    } finally {
      clearTimeout(late);
    }
  }

  protected put(text: string): void {
    this.#to.write(`${text}\0`);
  }

  /** Lets it write what it has to keep, such as cookies. */
  async end(): Promise<void> {
    if (this.isOver) return;
    void this.send("Browser.close").catch(() => {});
    await ended(this.#child, END_MS);
  }

  #end(): void {
    if (this.isOver) return;
    this.finish();
    this.#to.end();
  }

  async #hear(from: number): Promise<void> {
    const decoder = new TextDecoder();
    let parts: Uint8Array[] = [];
    try {
      for await (const chunk of isWindows ? pipeOf(from) : Bun.file(from).stream()) {
        let start = 0;
        for (let end = chunk.indexOf(0); end >= 0; end = chunk.indexOf(0, start)) {
          const last = chunk.subarray(start, end);
          this.take(decoder.decode(parts.length > 0 ? Buffer.concat([...parts, last]) : last));
          parts = [];
          start = end + 1;
        }
        if (start < chunk.length) parts.push(chunk.slice(start));
      }
    } catch {
      // It ends with the browser.
    } finally {
      try {
        // A handle of Windows is not a number of a file, and its pipe has closed it.
        if (!isWindows) closeSync(from);
      } catch {
        // The stream has closed it.
      }
    }
  }
}

/** On Windows what a child gives for its pipes are handles, which only `node:net` takes. */
function pipeOf(handle: number) {
  // It ends with the browser, which the process says itself.
  return connect({ fd: handle } as unknown as NetConnectOpts).on("error", () => {});
}

function writerOf(to: number): { write: (text: string) => void; end: () => void } {
  if (isWindows) {
    const pipe = pipeOf(to);
    return { write: (text) => void pipe.write(text), end: () => void pipe.destroy() };
  }
  const file = Bun.file(to).writer();
  return {
    write: (text) => {
      void file.write(text);
      void file.flush();
    },
    end: () => void Promise.resolve(file.end()).catch(() => {}),
  };
}

/** What a browser prints when Linux does not let it start, in words that help. */
function whyNot(said: string): string | undefined {
  const [, helper] = /SUID sandbox helper binary was found.*?make sure that (\S+)/s.exec(said) ?? [];
  if (helper)
    return `Linux does not let the browser protect itself from the pages. Allow it there once: sudo chown root ${helper} && sudo chmod 4755 ${helper}`;
  if (/No usable sandbox/.test(said))
    return "Linux does not let the browser protect itself from the pages, so it does not start";
  if (/Running as root without/.test(said))
    return "The browser does not run as root. Start Veynode as another user there";
  const [, missing] = /error while loading shared libraries: (\S+):/.exec(said) ?? [];
  if (missing) return `The browser needs ${missing}, which is not installed on that computer`;
  return undefined;
}
