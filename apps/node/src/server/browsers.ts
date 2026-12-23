import {
  type AskAnswer,
  ASK,
  commitTo,
  Connection,
  createNonce,
  numberOf,
  readCommit,
  readOpening,
  relayed,
  type Stream,
} from "@veynode/link";
import type { Browsers as Told } from "@veynode/protocol";

import type { ComputerStore, KnownBrowser } from "../store/computer-store";

/** How long the person has, and how long a browser that lost its connection finds its question again. */
const ASKING_MS = 5 * 60_000;
/** Numbers in that time. Somebody between the two has one chance with each to make both sides show the same. */
const MOST_ASKED = 5;
/** Connections of browsers that were not let in, or did not say yet who they are. */
const MOST_STRANGERS = 8;
const MOST_COMING = 32;
/** What one of those has to say is short. */
const MOST_BYTES_OF_STRANGER = 64 * 1024;

export type BrowsersOptions = {
  store: ComputerStore;
  /** What this computer is called now. */
  name: () => string;
  /** A page in a browser that was let in. */
  /** `aside` tells the page something that is long, and does not hold up the rest. */
  serve: (page: Stream, why: string, aside: (message: string) => void) => void;
  onChange: () => void;
};

type Asking = {
  id: string;
  name: string;
  commit: string;
  nonce: string;
  end: Timer;
  /** There is one once the browser has shown to what it was bound. */
  number?: string;
  said?: "allowed" | "refused";
  tell?: (answer: AskAnswer) => void;
};

/**
 * The browsers of the person's account, which come through the relay. Each one is let in here, by the person who sees the
 * same number on both: the account says only who may ask.
 */
export class Browsers {
  readonly #live = new Map<string, Set<Connection>>();
  readonly #strangers = new Set<Connection>();
  #asking: Asking | undefined;
  /** When it gave out a nonce. */
  #asked: number[] = [];

  constructor(private readonly options: BrowsersOptions) {}

  /** For the pages of this computer. */
  told(): Told {
    const { name, number, said } = this.#asking ?? {};
    return {
      known: this.options.store.browsers().map((one) => ({ ...one, online: this.#live.has(one.id) })),
      asking: name !== undefined && number !== undefined && said === undefined ? { name, number } : null,
    };
  }

  answer(number: string, allow: boolean): void {
    const asking = this.#asking;
    if (!asking || asking.number !== number || asking.said) throw new Error("No browser asks with this number");
    asking.said = allow ? "allowed" : "refused";
    const { store, onChange } = this.options;
    const { id, name } = asking;
    if (allow) store.setBrowsers([...store.browsers().filter((one) => one.id !== id), { id, name }]);
    asking.tell?.({ said: asking.said });
    onChange();
  }

  remove(id: string): void {
    this.#keep((one) => one.id !== id);
  }

  /** The devices that are signed in to the account now. A browser that is not one of them may not come any more. */
  only(devices: string[]): void {
    this.#keep(({ id }) => devices.includes(id));
  }

  #keep(stays: (one: KnownBrowser) => boolean): void {
    const { store, onChange } = this.options;
    const gone = store.browsers().filter((one) => !stays(one));
    if (gone.length === 0) return;
    store.setBrowsers(store.browsers().filter(stays));
    for (const { id } of gone) for (const connection of this.#live.get(id) ?? []) connection.forget();
    onChange();
  }

  /** All of them, and who asks. The ones that were let in may come again. */
  hangUp(): void {
    if (this.#asking) this.#drop(this.#asking);
    for (const all of [this.#strangers, ...this.#live.values()]) for (const one of all) one.close();
  }

  /** A device of the account called, and this socket leads to it. */
  take(socket: WebSocket): void {
    if (this.#strangers.size >= MOST_COMING) return socket.close();
    const { wire, hear } = relayed({
      send: (data) => socket.send(data as string),
      close: () => socket.close(),
    });
    const connection = this.#answer(wire);
    let said = 0;
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      const heard = hear(typeof data === "string" ? data : new Uint8Array(data));
      if (heard === undefined) return;
      said += heard.length;
      void connection.then((one) => {
        if (said > MOST_BYTES_OF_STRANGER && this.#strangers.has(one)) one.close();
        else one.hear(heard);
      });
    };
    socket.onclose = () => void connection.then((one) => one.ended());
  }

  async #answer(wire: Parameters<typeof Connection.answer>[0]): Promise<Connection> {
    const { store, serve, onChange } = this.options;
    const identity = await store.identity();
    const isKnown = (id: string) => store.browsers().some((one) => one.id === id);
    let from = "";
    let called = "";
    const connection: Connection = Connection.answer(
      wire,
      identity,
      { name: this.options.name().slice(0, 100) || "Computer", addresses: [] },
      {
        ready: (key, about) => {
          from = key;
          // It says this itself, and it is shown beside the number: so nothing that looks like one, or moves the words.
          called =
            about.name
              .replace(/[^A-Za-z ]/g, "")
              .trim()
              .slice(0, 40) || "Browser";
          if (!isKnown(key)) return true;
          this.#strangers.delete(connection);
          clearTimeout(late);
          const all = this.#live.get(key) ?? new Set();
          this.#live.set(key, all.add(connection));
          if (all.size === 1) onChange();
          return true;
        },
        stream: (stream, why) => {
          if (why === ASK) return this.#hearAsking(stream, from, called, identity.publicKey);
          if (this.#live.get(from)?.has(connection)) return serve(stream, why, aside);
          connection.forget();
        },
        forgotten: () => this.remove(from),
        closed: () => {
          clearTimeout(late);
          this.#strangers.delete(connection);
          const all = this.#live.get(from);
          if (!all?.delete(connection) || all.size > 0) return;
          this.#live.delete(from);
          onChange();
        },
      },
      (id) => isKnown(id) || this.#strangers.size <= MOST_STRANGERS,
    );
    const aside = (message: string) => {
      const own = connection.open("");
      own.send(message);
      own.close();
    };
    this.#strangers.add(connection);
    const late = setTimeout(() => connection.close(), ASKING_MS);
    return connection;
  }

  /** What the two say is in `ask.ts` of the package link. */
  #hearAsking(stream: Stream, id: string, name: string, me: string): void {
    const tell = (answer: AskAnswer) => stream.send(JSON.stringify(answer));
    let asking: Asking | undefined;
    const hear = async (data: string | Uint8Array) => {
      if (!asking) {
        asking = this.#begin(id, name, readCommit(data));
        return tell(asking ? { nonce: asking.nonce } : { said: "busy" });
      }
      const nonce = readOpening(data);
      if (nonce === null) return asking.said ? undefined : this.#drop(asking);
      if ((await commitTo(id, me, nonce)) !== asking.commit) throw new Error("It was bound to another one");
      const number = await numberOf(id, me, nonce, asking.nonce);
      // Another one took its place meanwhile.
      if (this.#asking !== asking) return tell({ said: "busy" });
      asking.number = number;
      asking.tell = tell;
      if (asking.said) tell({ said: asking.said });
      this.options.onChange();
    };
    let last = Promise.resolve();
    stream.onMessage = (data) => void (last = last.then(() => hear(data)).catch(() => stream.close()));
  }

  #drop(asking: Asking): void {
    if (this.#asking !== asking) return;
    clearTimeout(asking.end);
    this.#asking = undefined;
    this.options.onChange();
  }

  #begin(id: string, name: string, commit: string): Asking | undefined {
    const before = this.#asking;
    if (before?.id === id && before.commit === commit) return before;
    if (before && before.id !== id && this.told().asking) return undefined;
    const now = Date.now();
    this.#asked = this.#asked.filter((at) => now - at < ASKING_MS);
    if (this.#asked.length >= MOST_ASKED) return undefined;
    this.#asked.push(now);
    clearTimeout(before?.end);
    const end = setTimeout(() => this.#drop(asking), ASKING_MS);
    const asking: Asking = { id, name, commit, nonce: createNonce(), end };
    return (this.#asking = asking);
  }
}
