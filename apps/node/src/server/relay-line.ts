import { relayPath, type SignedIn } from "@veynode/link";
import { type Directory, RELAY_PING, RELAY_PING_MS, RELAY_PONG, RelayEnd, relayNews } from "@veynode/protocol";

import { numbersHere } from "./devices";

const FIRST_RETRY_MS = 1000;
const LAST_RETRY_MS = 30_000;
/** So often it looks whether the line is still there. A computer that slept or moved finds out here that it is not. */
const LOOK_MS = 5000;
/** An answer to a ping takes no longer. */
const ANSWER_MS = 10_000;

export type RelayLineOptions = {
  /** A device of the account calls: this is the socket to it. The relay knows only which one, and may say anything. */
  onCall: (socket: WebSocket) => void;
  /** Which devices the account has now, says the gateway. */
  onDirectory: (directory: Directory) => void;
  /** The line is back after a while, or the relay does not know this computer: the gateway has to be told that it is there. */
  confirm: () => void;
  /** Whether this computer hears of the others, when that has changed. */
  onUp: (isUp: boolean) => void;
};

/** The line to the relay, by which this computer hears that a device of the person's account calls it from anywhere. */
export class RelayLine {
  /** Undefined: signed out, and it keeps none. */
  #signedIn: SignedIn | undefined;
  /** Ends the line there is. */
  #end: (() => void) | undefined;
  #retry: Timer | undefined;
  #wait = FIRST_RETRY_MS;
  #isUp = true;

  constructor(private readonly options: RelayLineOptions) {}

  /** Another sign-in has other keys, and a line of its own. */
  keep(signedIn: SignedIn | undefined): void {
    if (signedIn?.identity.publicKey === this.#signedIn?.identity.publicKey) return;
    this.#signedIn = signedIn;
    clearTimeout(this.#retry);
    this.#wait = FIRST_RETRY_MS;
    this.#end?.();
    if (signedIn) void this.#open(signedIn);
  }

  #say(isUp: boolean): void {
    if (isUp === this.#isUp) return;
    this.#isUp = isUp;
    this.options.onUp(isUp);
  }

  async #open(signedIn: SignedIn): Promise<void> {
    const socket = await ask(signedIn);
    if (this.#signedIn !== signedIn) return socket.close();
    const pulse = new Pulse(performance.now(), Date.now(), numbersHere());
    const end = () => {
      this.#end = undefined;
      clearInterval(beat);
      socket.close();
    };
    this.#end = end;
    const lost = (code?: number) => {
      if (this.#end !== end) return;
      end();
      this.#say(false);
      // It was signed out from another device, or was off for a day.
      if (code === RelayEnd.signedOut) this.options.confirm();
      // The other one that has this line is on the same data, and would lose it again and again.
      if (code === RelayEnd.replaced) this.#wait = LAST_RETRY_MS;
      // All lines are lost at once when the relay starts anew, and do not come back at once.
      this.#retry = setTimeout(() => void this.#open(signedIn), this.#wait * (0.75 + Math.random() / 2));
      this.#wait = Math.min(this.#wait * 2, LAST_RETRY_MS);
    };
    const beat = setInterval(() => {
      const next = pulse.look(performance.now(), Date.now(), numbersHere());
      if (next === "lost") lost();
      else if (next === "ping" && socket.readyState === WebSocket.OPEN) socket.send(RELAY_PING);
    }, LOOK_MS);
    socket.onclose = ({ code }) => lost(code);
    socket.onmessage = ({ data }: MessageEvent<string>) => {
      // What still came for the account before is not for the one now.
      if (this.#end !== end) return;
      pulse.heard(performance.now());
      if (data === RELAY_PONG) return;
      const news = readNews(data);
      if (!news) return;
      if (this.#wait > FIRST_RETRY_MS) this.options.confirm();
      this.#wait = FIRST_RETRY_MS;
      this.#say(true);
      if ("call" in news) void ask(signedIn, news.call).then(this.options.onCall);
      else this.options.onDirectory(news.directory);
    };
  }
}

/** `answer`: the call that it takes. */
async function ask({ gateway, account, identity }: SignedIn, answer?: string): Promise<WebSocket> {
  const path = await relayPath(identity, { account, ...(answer !== undefined && { answer }) });
  const socket = new WebSocket(gateway.replace(/^http/, "ws") + path);
  socket.binaryType = "arraybuffer";
  return socket;
}

/**
 * What to do about a line that may be gone. The relay goes by the pings alone, so they go out whatever else is heard.
 * `now` is a clock that nobody sets, but it stands still while the computer sleeps: `time` is the one that does not.
 * `here`: the computer's addresses. The line went out by one of them.
 */
export class Pulse {
  #heard: number;
  #pinged: number;
  #looked: number;
  #here: string[];

  constructor(now: number, time: number, here: string[] = []) {
    [this.#heard, this.#pinged, this.#looked, this.#here] = [now, now, time, here];
  }

  heard(now: number): void {
    this.#heard = now;
  }

  look(now: number, time: number, here: string[] = []): "ping" | "lost" | undefined {
    const slept = time - this.#looked > RELAY_PING_MS;
    // One that came beside them, as with a VPN, changes nothing for the line.
    const moved = this.#here.some((address) => !here.includes(address));
    [this.#looked, this.#here] = [time, here];
    if (slept || moved || now - this.#heard > RELAY_PING_MS + ANSWER_MS) return "lost";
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
