import { createSecret } from "@veynode/crypto";
import { type About, Connection, type Events, MOST_AT_ONCE, readInvite, type Stream, writeInvite } from "@veynode/link";
import type { Computer } from "@veynode/protocol";
import { hostname, networkInterfaces } from "node:os";

import type { ComputerStore } from "../store/computer-store";

const INVITE_MS = 10 * 60_000;
const OPEN_MS = 3000;
const FIRST_RETRY_MS = 1000;
const LAST_RETRY_MS = 30_000;
const BRIEF_MS = 10_000;
/** Connections of which nobody knows yet who they are. */
const MAX_STRANGERS = 32;
/** What may wait for a computer that takes it slowly. */
const MAX_WAITING_BYTES = 260 * 1024 * 1024;

export type ComputersOptions = {
  store: ComputerStore;
  /** What this one is called now, for the others. */
  name: () => string;
  /** Where the others connect. The port is open only while one may come. */
  port: number;
  /** A page on another computer wants to see this one. */
  serve: (page: Stream, why: string) => void;
  onChange: () => void;
  /** Where this computer can be reached, for others on its networks. */
  addresses?: (port: number) => string[];
};

/** What its system calls this computer. */
export const thisComputer = () => hostname().replace(/\.local$/, "");

/** The other computers: the ones this one connects to, and the ones that connect to it. */
export class Computers {
  readonly #live = new Map<string, Connection>();
  readonly #retries = new Map<string, Timer>();
  /** How long after a brief connection the next try waits. */
  readonly #waits = new Map<string, number>();
  #invite: { secret: Uint8Array; end: Timer } | undefined;
  #listener: Bun.Server<{ connection?: Connection }> | undefined;
  #strangers = 0;
  #stopped = false;

  constructor(private readonly options: ComputersOptions) {
    for (const { id, addresses } of options.store.all()) if (addresses.length > 0) void this.#keep(id, FIRST_RETRY_MS);
    this.#listen().catch((error: unknown) => console.warn("Other computers cannot connect:", error));
  }

  list(): Computer[] {
    return this.options.store.all().map(({ id, name }) => ({ id, name, online: this.#live.has(id) }));
  }

  /** A new code takes the place of the last one. */
  async invite(): Promise<{ code: string; until: number }> {
    const { publicKey: key } = await this.options.store.identity();
    clearTimeout(this.#invite?.end);
    const secret = createSecret();
    this.#invite = { secret, end: setTimeout(() => this.#endInvite(), INVITE_MS) };
    try {
      await this.#listen();
      const addresses = this.#addresses();
      if (addresses.length === 0) throw new Error("This computer is in no network");
      return { code: writeInvite({ key, secret, addresses }), until: Date.now() + INVITE_MS };
    } catch (error) {
      this.#endInvite();
      throw error;
    }
  }

  async join(code: string): Promise<Computer> {
    const invite = readInvite(code);
    if (!invite) throw new Error("This is not a code. Copy all of it");
    const { store } = this.options;
    if (invite.key === (await store.identity()).publicKey) throw new Error("This code is of this computer");
    await this.#dial(invite.key, invite.addresses, invite.secret);
    const { id, name } = store.get(invite.key)!;
    return { id, name, online: true };
  }

  remove(id: string): void {
    this.options.store.remove(id);
    clearTimeout(this.#retries.get(id));
    this.#retries.delete(id);
    const connection = this.#live.get(id);
    this.#live.delete(id);
    connection?.forget();
    this.#changed();
  }

  /** A way for a page here to that computer's node. Undefined while it is not connected. */
  open(id: string, why: string): Stream | undefined {
    return this.#live.get(id)?.open(why);
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#invite?.end);
    for (const retry of this.#retries.values()) clearTimeout(retry);
    for (const connection of this.#live.values()) connection.close();
    await this.#listener?.stop(true);
  }

  #changed(): void {
    this.#listen().catch((error: unknown) => console.warn("Other computers cannot connect:", error));
    this.options.onChange();
  }

  #endInvite(): void {
    clearTimeout(this.#invite?.end);
    this.#invite = undefined;
    void this.#listen().catch(() => {});
  }

  #about = (): About => ({ name: this.options.name().slice(0, 100) || "Computer", addresses: this.#addresses() });

  #addresses(): string[] {
    const port = this.#listener?.port;
    return port === undefined ? [] : (this.options.addresses ?? addressesHere)(port);
  }

  /** Opens the port when a computer may come, and closes it when none does. */
  async #listen(): Promise<void> {
    const { store, port } = this.options;
    const wanted = () =>
      !this.#stopped && (this.#invite !== undefined || store.all().some(({ addresses }) => addresses.length === 0));
    if (!wanted()) {
      const listener = this.#listener;
      this.#listener = undefined;
      return void (await listener?.stop());
    }
    const identity = await store.identity();
    if (this.#listener || !wanted()) return;
    this.#listener = Bun.serve<{ connection?: Connection }>({
      hostname: "0.0.0.0",
      port,
      fetch: (request, server) => {
        // A browser always says from which page it asks, and no page has business here.
        if (new URL(request.url).pathname !== "/peer" || request.headers.has("origin"))
          return new Response("Not found", { status: 404 });
        if (this.#strangers >= MAX_STRANGERS) return new Response("Busy", { status: 503 });
        return server.upgrade(request, { data: {} }) ? undefined : new Response("Not found", { status: 404 });
      },
      websocket: {
        maxPayloadLength: MOST_AT_ONCE,
        // A frame that is left out would end the connection: rather that than a wait without end.
        backpressureLimit: MAX_WAITING_BYTES,
        closeOnBackpressureLimit: true,
        open: (socket) => {
          this.#strangers++;
          let invited = false;
          const wire = {
            send: (data: string | Uint8Array) => void socket.send(data),
            close: () => socket.close(),
          };
          const events = this.#events(
            () => socket.data.connection!,
            (id, about) => {
              const known = store.get(id);
              // Two may have come with the same code: it is for the first.
              if (!known && !(invited && this.#invite)) return false;
              if (invited) {
                clearTimeout(this.#invite?.end);
                this.#invite = undefined;
              }
              // One that came with a code comes to us from now on, also if it was we who went to it before.
              store.set({ id, name: about.name, addresses: invited ? [] : (known?.addresses ?? []) });
              return true;
            },
            () => this.#strangers--,
          );
          socket.data.connection = Connection.answer(wire, identity, this.#about(), events, async (from, knows) => {
            invited = this.#invite !== undefined && (await knows(this.#invite.secret));
            return invited || store.get(from) !== undefined;
          });
        },
        // Its buffer is used again, and the frame waits for its turn.
        message: (socket, message) =>
          socket.data.connection?.hear(typeof message === "string" ? message : new Uint8Array(message)),
        close: (socket) => socket.data.connection?.ended(),
      },
    });
  }

  /** `settled`: it is no stranger any more, or gone. */
  #events(connection: () => Connection, admit: (id: string, about: About) => boolean, settled: () => void): Events {
    let id: string | undefined;
    let since = 0;
    let waiting = true;
    const settle = () => {
      if (waiting) settled();
      waiting = false;
    };
    return {
      ready: (key, about) => {
        settle();
        if (this.#stopped || !admit(key, about)) return false;
        id = key;
        since = performance.now();
        const before = this.#live.get(key);
        this.#live.set(key, connection());
        before?.close();
        this.#changed();
        return true;
      },
      stream: this.options.serve,
      forgotten: () => {
        if (id === undefined) return;
        this.options.store.remove(id);
        this.#live.delete(id);
        this.#changed();
      },
      closed: () => {
        settle();
        if (id === undefined || this.#live.get(id) !== connection()) return;
        this.#live.delete(id);
        this.options.onChange();
        if (!this.options.store.get(id)?.addresses.length) return;
        // One with the same keys, as after a move to a new computer, takes the place of this one each time it comes.
        const wait = performance.now() - since < BRIEF_MS ? (this.#waits.get(id) ?? FIRST_RETRY_MS) : FIRST_RETRY_MS;
        this.#waits.set(id, Math.min(wait * 2, LAST_RETRY_MS));
        this.#again(id, wait);
      },
    };
  }

  #again(id: string, wait: number): void {
    if (this.#stopped) return;
    clearTimeout(this.#retries.get(id));
    this.#retries.set(
      id,
      setTimeout(() => void this.#keep(id, Math.min(wait * 2, LAST_RETRY_MS)), wait),
    );
  }

  /** Connects to one it knows, and tries again until it is there. */
  async #keep(id: string, wait: number): Promise<void> {
    const known = this.options.store.get(id);
    if (!known || this.#stopped || this.#live.has(id)) return;
    await this.#dial(id, known.addresses).catch(() => this.options.store.get(id) && this.#again(id, wait));
  }

  /** One address after another, until that computer answers at one. */
  async #dial(id: string, addresses: string[], invitation?: Uint8Array): Promise<void> {
    let answered = false;
    for (const address of addresses) {
      const socket = await opened(`ws://${address}/peer`);
      if (!socket) continue;
      answered = true;
      if (await this.#greet(socket, id, addresses, invitation)) return;
    }
    throw new Error(
      answered
        ? "The other computer did not accept the code. It works once, for ten minutes"
        : "The other computer cannot be reached. Both have to be on the same network",
    );
  }

  /** Whether it is that computer and lets this one in. */
  async #greet(socket: WebSocket, id: string, tried: string[], invitation?: Uint8Array): Promise<boolean> {
    const { store } = this.options;
    const identity = await store.identity();
    return await new Promise<boolean>((resolve) => {
      const wire = { send: (data: string | Uint8Array) => socket.send(data as string), close: () => socket.close() };
      const connection: Connection = Connection.start(
        wire,
        identity,
        id,
        this.#about(),
        this.#events(
          () => connection,
          (_, about) => {
            // Removed here meanwhile.
            if (!invitation && !store.get(id)) return false;
            store.set({ id, name: about.name, addresses: about.addresses.length > 0 ? about.addresses : tried });
            resolve(true);
            return true;
          },
          () => queueMicrotask(() => resolve(false)),
        ),
        invitation,
      );
      socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) =>
        connection.hear(typeof data === "string" ? data : new Uint8Array(data));
      socket.onclose = () => connection.ended();
    });
  }
}

/** Undefined when nobody is there. */
const opened = (url: string) =>
  new Promise<WebSocket | undefined>((resolve) => {
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    const late = setTimeout(() => {
      resolve(undefined);
      socket.close();
    }, OPEN_MS);
    socket.onopen = () => {
      clearTimeout(late);
      resolve(socket);
    };
    socket.onclose = () => {
      clearTimeout(late);
      resolve(undefined);
    };
  });

/** Its name in the local network first: that stays when its number changes. */
function addressesHere(port: number): string[] {
  const numbers = Object.values(networkInterfaces())
    .flatMap((one) => one ?? [])
    .filter(({ family, internal, address }) => family === "IPv4" && !internal && !address.startsWith("169.254."))
    .map(({ address }) => address);
  const names = hostname().endsWith(".local") ? [hostname()] : [];
  return [...names, ...numbers].slice(0, 8).map((host) => `${host}:${port}`);
}
