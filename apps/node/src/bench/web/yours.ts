import type { WebLink } from "@veynode/protocol";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { type BrowserEvent, BrowserLink } from "./cdp";

/** Where a browser says how it can be reached, once the person lets other programs in. It has nothing else in it. */
const ADDRESS_FILE = "DevToolsActivePort";
/** What it takes first, for where the system keeps us from reading that. */
const USUAL = { port: 9222, path: "/devtools/browser" };
const ANSWER_MS = 2_000;
/** It asks the person only if it has not let us in at once. */
const ASKS_MS = 300;

/** Why there is no connection with it. */
export class NotLinked extends Error {
  readonly link: WebLink;

  constructor(link: "off" | "refused", name: string) {
    super(
      link === "off"
        ? `${name} cannot be reached: it is not open on that computer, or lets no other program in. Its tab says how to change that`
        : `${name} did not let Veynode in`,
    );
    this.link = link;
  }
}

/**
 * The browser that the person uses themselves, with all they are signed in to. It lets a program in when they have
 * switched that on, and asks them each time. Nothing here may end it, or look at the tabs that are not Veynode's.
 */
export class YourBrowser extends BrowserLink {
  readonly #socket: WebSocket;

  private constructor(socket: WebSocket, onEvent: (event: BrowserEvent) => void, onEnd: () => void) {
    super(onEvent);
    this.#socket = socket;
    socket.addEventListener("message", ({ data }) => this.take(String(data)));
    socket.addEventListener("close", () => {
      this.finish();
      onEnd();
    });
  }

  /** `folder`: where the browser keeps what is the person's. `onAsks`: it waits for them now. */
  static async link(
    { name, folder }: { name: string; folder: string },
    on: { asks: () => void; event: (event: BrowserEvent) => void; end: () => void },
    signal: AbortSignal,
  ): Promise<YourBrowser> {
    const address = addressIn(folder);
    if (!address || !(await answers(address.port))) throw new NotLinked("off", name);
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}${address.path}`);
    const asks = setTimeout(on.asks, ASKS_MS);
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    const refused = () => reject(new NotLinked("refused", name));
    socket.addEventListener("open", () => resolve());
    socket.addEventListener("error", refused);
    socket.addEventListener("close", refused);
    signal.addEventListener("abort", refused);
    try {
      signal.throwIfAborted();
      await promise;
    } catch (error) {
      socket.close();
      throw error;
    } finally {
      clearTimeout(asks);
    }
    return new YourBrowser(socket, on.event, on.end);
  }

  protected put(text: string): void {
    this.#socket.send(text);
  }

  /** Only the connection: the browser is the person's. */
  end(): Promise<void> {
    this.#socket.close();
    return Promise.resolve();
  }
}

function addressIn(folder: string): { port: number; path: string } | undefined {
  try {
    const [port, path = ""] = readFileSync(join(folder, ADDRESS_FILE), "utf8").trim().split("\n");
    return /^\d+$/.test(port!) && path.startsWith("/devtools/browser") ? { port: Number(port), path } : undefined;
  } catch (error) {
    // A Mac keeps the folders of some browsers from all other programs.
    return /^E(PERM|ACCES)$/.test((error as { code?: string }).code ?? "") ? USUAL : undefined;
  }
}

/** Whether something is there: the file stays when the browser ends. What it says does not matter. */
const answers = (port: number): Promise<boolean> =>
  fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(ANSWER_MS) }).then(
    () => true,
    () => false,
  );
