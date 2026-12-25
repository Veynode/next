import { type Directory, RELAY_PING_MS, RelayEnd, type RelayNews } from "@veynode/protocol";

/** A connection says at most 1 MiB in one message, and what its encryption adds. */
export const MOST_BYTES = 2 * 1024 * 1024;
/** What may wait here for an end that takes it slowly. The ends keep to less themselves (`relayed` in packages/link). */
const MOST_WAITING = 4 * 1024 * 1024;
/** And for all ends together: where Cloudflare runs it, the memory that holds it is 128 MB. */
const MOST_IN_ALL = 48 * 1024 * 1024;
/** With less than this waiting for it, an end is not the slow one. */
const A_LITTLE = MOST_WAITING / 16;
/** Each page that is open calls each computer. */
const MOST_CALLS = 64;
/** Of one device, so that it leaves room for the others. */
const MOST_OF_ONE = 48;
const ANSWER_MS = 10_000;

/** What whoever has the sockets of one account does for the relay. */
export interface Sockets<Socket> {
  /** Those of this `kind` are enough, if one is given. More do no harm. */
  all(kind?: string): Socket[];
  about(socket: Socket): {
    /** `line:` and a computer, or `call:` and a call. */
    kind: string;
    /** Whose it is. */
    device: string;
    isOpen: boolean;
    /** When it last said something, in ms. */
    heard: number;
    /** How many bytes it has not taken yet. */
    waiting: number;
  };
}
type Way = { send(data: string | ArrayBuffer | Uint8Array): unknown; close(code: number): void };
type Ringing = { from: string; to: string; answered: (there: boolean) => void };

/**
 * The relay for the devices of one account: it passes what one says to the other as it is, and can read none of it. A
 * computer that wants to be reached has a socket here, its line. Who calls it waits until it has opened another one for
 * the call. It has no list of its own of what is open, as the one who has the sockets may forget all else meanwhile.
 */
export class Relay<Socket extends Way> {
  /** Only as long as the caller's request is open. */
  readonly #ringing = new Map<string, Ringing>();

  constructor(private readonly sockets: Sockets<Socket>) {}

  /** What a new socket of this device is, or why there is none. Once it is open, `opened` has to hear of it. */
  async ask({ from, to, answer }: { from: string; to?: string; answer?: string }): Promise<string | number> {
    if (to) return await this.#call(from, to);
    if (!answer) {
      for (const [socket] of this.#open(`line:${from}`)) socket.close(RelayEnd.replaced);
      return `line:${from}`;
    }
    return this.#ringing.get(answer)?.to === from ? `call:${answer}` : RelayEnd.over;
  }

  /** The caller's socket opens when the other one is there: so nothing it says is lost, and nothing has to be kept. */
  async #call(from: string, to: string): Promise<string | number> {
    const open = this.#open();
    const line = open.find(([, about]) => about.kind === `line:${to}` && isThere(about))?.[0];
    if (!line) return RelayEnd.off;
    const calls = new Set(open.flatMap(([, { kind }]) => (kind.startsWith("call:") ? [kind] : [])));
    const ringing = [...this.#ringing.values()];
    const own = [...open.map(([, { device }]) => device), ...ringing.map((one) => one.from)];
    if (own.filter((one) => one === from).length >= MOST_OF_ONE || calls.size + ringing.length >= MOST_CALLS)
      return RelayEnd.busy;
    const call = crypto.randomUUID();
    const isThereNow = await new Promise<boolean>((resolve) => {
      const late = setTimeout(resolve, ANSWER_MS, false);
      const answered = (there: boolean) => {
        clearTimeout(late);
        resolve(there);
      };
      this.#ringing.set(call, { from, to, answered });
      tell(line, { call });
    });
    this.#ringing.delete(call);
    return isThereNow ? `call:${call}` : RelayEnd.off;
  }

  opened(kind: string): void {
    this.#ringing.get(kind.slice("call:".length))?.answered(true);
  }

  // Not async: the messages have to go on in their order.
  heard(socket: Socket, message: string | ArrayBuffer | Uint8Array): void {
    const other = this.#otherEnd(socket);
    const size = typeof message === "string" ? message.length : message.byteLength;
    if (!other || size > MOST_BYTES) return this.end(socket, RelayEnd.over);
    if (this.#isSlow(other)) {
      other.close(RelayEnd.slow);
      return socket.close(RelayEnd.slow);
    }
    other.send(message);
  }

  #isSlow(socket: Socket): boolean {
    const { waiting } = this.sockets.about(socket);
    if (waiting < A_LITTLE) return false;
    if (waiting > MOST_WAITING) return true;
    return this.sockets.all().reduce((all, one) => all + this.sockets.about(one).waiting, 0) > MOST_IN_ALL;
  }

  /** True when a computer went: the others have to hear of it. */
  closed(socket: Socket, why: number): boolean {
    this.end(socket);
    return this.sockets.about(socket).kind.startsWith("line:") && why !== RelayEnd.replaced;
  }

  /** The other end is then of no use. */
  end(socket: Socket, why: number = RelayEnd.over): void {
    const other = this.#otherEnd(socket);
    // First, as the end of the other one may come back here at once.
    socket.close(why);
    other?.close(RelayEnd.over);
  }

  /** The computers that can be called. */
  online(): string[] {
    return this.#open().flatMap(([, about]) =>
      about.kind.startsWith("line:") && isThere(about) ? [about.device] : [],
    );
  }

  /** Who is in the account now: the computers hear it, if it `tells`, and those who are not lose their sockets. */
  changed(directory: Directory, tells = true): void {
    const { devices: all, controlled = [] } = directory;
    const devices = new Set([...all, ...controlled].map(({ certificate }) => certificate.claims.id));
    for (const [socket, { kind, device }] of this.#open()) {
      if (!devices.has(device)) this.end(socket, RelayEnd.signedOut);
      else if (tells && kind.startsWith("line:")) tell(socket, { directory });
    }
  }

  /** Without those whose network went: they may be here for long after they were closed. */
  #open(only?: string) {
    return this.sockets
      .all(only)
      .map((socket) => [socket, this.sockets.about(socket)] as const)
      .filter(([, { isOpen, kind }]) => isOpen && (only === undefined || kind === only));
  }

  #otherEnd(socket: Socket): Socket | undefined {
    const { kind } = this.sockets.about(socket);
    if (!kind.startsWith("call:")) return undefined;
    return this.#open(kind).find(([other]) => other !== socket)?.[0];
  }
}

const tell = (line: Way, news: RelayNews) => line.send(JSON.stringify(news));
/** A computer that went to sleep does not close its line. */
const isThere = ({ heard }: { heard: number }) => Date.now() - heard < 2.5 * RELAY_PING_MS;
