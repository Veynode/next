import type { Identity } from "@veynode/crypto";
import { relayPath } from "@veynode/link";
import { RELAY_PING, RELAY_PING_MS, RELAY_PONG, RelayEnd, relayNews } from "@veynode/protocol";

const FIRST_RETRY_MS = 1000;
const LAST_RETRY_MS = 30_000;
/** So often it looks whether the line is still there. A computer that slept finds out here that it is not. */
const LOOK_MS = 5000;
/** An answer to a ping takes no longer. */
const ANSWER_MS = 10_000;

export type RelayLineOptions = {
  /** The account service, whose relay it is. */
  service: string;
  identity: () => Promise<Identity>;
  /** A device of the account calls: this is the socket to it. The relay knows only which one, and may say anything. */
  onCall: (socket: WebSocket) => void;
  /** Who is signed in to the account now. */
  onDevices: (devices: string[]) => void;
  /** The relay does not know this computer as one of an account: it is signed out, or its clock is wrong. */
  onSignedOut: () => void;
};

/** The line to the relay, by which this computer hears that a device of the person's account calls it from anywhere. */
export class RelayLine {
  #isWanted = false;
  /** Ends the line there is. */
  #end: (() => void) | undefined;
  #retry: Timer | undefined;
  #wait = FIRST_RETRY_MS;

  constructor(private readonly options: RelayLineOptions) {}

  keep(wanted: boolean): void {
    if (wanted === this.#isWanted) return;
    this.#isWanted = wanted;
    clearTimeout(this.#retry);
    this.#wait = FIRST_RETRY_MS;
    if (wanted) void this.#open();
    else this.#end?.();
  }

  async #open(): Promise<void> {
    const socket = await this.#ask({});
    if (!this.#isWanted || this.#end) return socket.close();
    const pulse = new Pulse(performance.now(), Date.now());
    const end = () => {
      this.#end = undefined;
      clearInterval(beat);
      socket.close();
    };
    this.#end = end;
    const lost = (code?: number) => {
      if (this.#end !== end) return;
      end();
      if (code === RelayEnd.signedOut) this.options.onSignedOut();
      if (!this.#isWanted) return;
      // The other one that has this line is on the same data, and would lose it again and again.
      if (code === RelayEnd.replaced || code === RelayEnd.signedOut) this.#wait = LAST_RETRY_MS;
      // All lines are lost at once when the relay starts anew, and do not come back at once.
      this.#retry = setTimeout(() => void this.#open(), this.#wait * (0.75 + Math.random() / 2));
      this.#wait = Math.min(this.#wait * 2, LAST_RETRY_MS);
    };
    const beat = setInterval(() => {
      const next = pulse.look(performance.now(), Date.now());
      if (next === "lost") lost();
      else if (next === "ping" && socket.readyState === WebSocket.OPEN) socket.send(RELAY_PING);
    }, LOOK_MS);
    socket.onclose = ({ code }) => lost(code);
    socket.onmessage = ({ data }: MessageEvent<string>) => {
      pulse.heard(performance.now());
      if (data === RELAY_PONG) return;
      const news = readNews(data);
      if (!news) return;
      this.#wait = FIRST_RETRY_MS;
      if ("call" in news) void this.#ask({ answer: news.call }).then(this.options.onCall);
      else this.options.onDevices(news.devices);
    };
  }

  async #ask(what: { answer?: string }): Promise<WebSocket> {
    const { service, identity } = this.options;
    const socket = new WebSocket(service.replace(/^http/, "ws") + (await relayPath(service, await identity(), what)));
    socket.binaryType = "arraybuffer";
    return socket;
  }
}

/**
 * What to do about a line that may be gone. The relay goes by the pings alone, so they go out whatever else is heard.
 * `now` is a clock that nobody sets, but it stands still while the computer sleeps: `time` is the one that does not.
 */
export class Pulse {
  #heard: number;
  #pinged: number;
  #looked: number;

  constructor(now: number, time: number) {
    [this.#heard, this.#pinged, this.#looked] = [now, now, time];
  }

  heard(now: number): void {
    this.#heard = now;
  }

  look(now: number, time: number): "ping" | "lost" | undefined {
    const slept = time - this.#looked > RELAY_PING_MS;
    this.#looked = time;
    if (slept || now - this.#heard > RELAY_PING_MS + ANSWER_MS) return "lost";
    if (now - this.#pinged < RELAY_PING_MS) return undefined;
    this.#pinged = now;
    return "ping";
  }
}

function readNews(data: string) {
  try {
    return relayNews.safeParse(JSON.parse(data)).data;
  } catch {
    return undefined;
  }
}
