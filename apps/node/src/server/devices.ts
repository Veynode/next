import {
  type About,
  Connection,
  type Events,
  MOST_AT_ONCE,
  relayed,
  relaySocket,
  type SignedIn,
  type Stream,
  type Wire,
} from "@veynode/link";
import { type Computer, type Device, RelayEnd, withoutSecrets } from "@veynode/protocol";
import { hostname, networkInterfaces } from "node:os";

import type { AccountStore } from "../store/account-store";
import { nearWire } from "./near-wire";

/** For all addresses in the local network together. Away from home nobody is there, or somebody else. */
const NEAR_MS = 900;
/** The relay waits ten seconds for the other computer. A network that swallows everything says nothing for minutes. */
const FAR_MS = 20_000;
/** A page that is loaded again finds the connection still there. */
const REST_MS = 60_000;
/** Connections of which nobody knows yet who they are. Those in the local network leave room for those from the relay. */
const MOST_STRANGERS = 32;
/** What may wait for a computer that takes it slowly. */
const MAX_WAITING_BYTES = 260 * 1024 * 1024;

export type DevicesOptions = {
  store: AccountStore;
  /** Those of the account, with their names. */
  devices: () => Promise<Device[]>;
  /** What this one is called now. */
  name: () => string;
  /** Where other computers in the local network connect. The port is open only while the account has any. */
  port: number;
  /**
   * A page on another device wants to see this computer. `from`: which device, and the port of the node it is served by,
   * if that is one. `aside` tells the page something that is long, and does not hold up the rest.
   */
  serve: (page: Stream, from: { device: string; port: number }, aside: (message: string) => void) => void;
  /** `list` says something else, or this computer is signed in to another account, or to none. */
  onChange: () => void;
  /** The relay says that a computer is off, which the gateway tells nobody by itself. */
  onOff: () => void;
  /** Where this computer can be reached, for others on its networks. */
  addresses?: (port: number) => string[];
};

/** What its system calls this computer. */
export const thisComputer = () => hostname().replace(/\.local$/, "");

/** The way to another computer, which all pages here share. `pages`: what the pages hear, by the names it knows them by. */
type Call = {
  pages: Map<string, Stream>;
  ready: Promise<Connection>;
  connection?: Connection;
  rest?: Timer;
};
type Try = { ready: Promise<Connection>; end: () => void };

/**
 * The other devices of the person's account: those that come to this computer, and the computers that a page here wants
 * to see. Who belongs to the account say the certificates that `AccountClient` has looked at, and no gateway or relay: so
 * in the local network they also find each other without either.
 */
export class Devices {
  /** By device, whichever side began. */
  readonly #live = new Map<string, Set<Connection>>();
  readonly #strangers = { near: new Set<Connection>(), far: new Set<Connection>() };
  readonly #calls = new Map<string, Call>();
  /** Once `list` has what this computer knew when it was stopped. */
  readonly listed: Promise<void>;
  #listener: Bun.Server<{ connection?: Connection | undefined }> | undefined;
  /** This computer, as it is signed in now. */
  #me: string | undefined;
  #list: Computer[] = [];
  #said = "";
  #tells = 0;
  #pages = 0;
  #isTold = true;
  #isStopped = false;

  constructor(private readonly options: DevicesOptions) {
    this.listed = this.changed();
  }

  /** The other computers, by name. */
  list(): Computer[] {
    return this.#list;
  }

  /** What they know this one by. */
  get here(): string | undefined {
    return this.#me;
  }

  /** The account has other devices now, or it is another one. */
  changed(): Promise<void> {
    const { store } = this.options;
    const me = store.now()?.identity.publicKey;
    const isAnother = me !== this.#me;
    this.#me = me;
    for (const [id, all] of this.#live)
      if (isAnother || !store.has(id)) for (const connection of [...all]) connection.close();
    this.#listen();
    return this.#tell();
  }

  /** Whether the gateway says who is there. While it does not, one whose address is known may be there all the same. */
  told(isTold: boolean): Promise<void> {
    this.#isTold = isTold;
    return this.#tell();
  }

  /** A device calls through the relay, and this socket leads to it. */
  take(socket: WebSocket): void {
    const { wire, hear } = relayed(socket as Wire);
    const connection = this.#answer({ ...wire, pack }, this.#strangers.far);
    if (!connection) return socket.close();
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      const heard = hear(plain(data));
      if (heard !== undefined) connection.hear(heard);
    };
    socket.onclose = () => connection.ended();
  }

  /**
   * A way for a page here to that computer's node. What the page says before there is one goes with it then, and without
   * one it closes. `port`: of the node here.
   */
  open(id: string, port: number): Stream {
    const call = this.#call(id);
    const page = String(++this.#pages);
    const early: (string | Uint8Array)[] = [];
    let way: Stream | undefined;
    const leave = () => {
      if (!call.pages.delete(page) || call.pages.size > 0) return;
      call.rest = setTimeout(() => call.connection?.close(), REST_MS);
    };
    const stream: Stream = {
      send: (data) => {
        if (way) way.send(data);
        // Copied, as its buffer is used again.
        else early.push(typeof data === "string" ? data : new Uint8Array(data));
      },
      close: () => {
        leave();
        way?.close();
      },
      onMessage: () => {},
      onClose: () => {},
    };
    const lost = () => {
      if (!call.pages.has(page)) return;
      leave();
      stream.onClose();
    };
    call.pages.set(page, stream);
    call.ready.then((connection) => {
      if (!call.pages.has(page)) return;
      // It went again in this moment, and would say nothing of it any more.
      if (!this.#isLive(id, connection)) return lost();
      way = connection.open(`${port}/${page}`);
      way.onMessage = (data) => stream.onMessage(data);
      way.onClose = lost;
      for (const data of early.splice(0)) way.send(data);
    }, lost);
    return stream;
  }

  async stop(): Promise<void> {
    this.#isStopped = true;
    for (const all of [...Object.values(this.#strangers), ...this.#live.values()])
      for (const connection of [...all]) connection.close();
    await this.#listener?.stop(true);
  }

  #isLive = (id: string, connection: Connection) => this.#live.get(id)?.has(connection) ?? false;

  #call(id: string): Call {
    const before = this.#calls.get(id);
    if (before && (!before.connection || this.#isLive(id, before.connection))) {
      clearTimeout(before.rest);
      return before;
    }
    const pages: Call["pages"] = new Map();
    const call: Call = { pages, ready: this.#connect(id, pages) };
    this.#calls.set(id, call);
    call.ready.then(
      (connection) => (call.connection = connection),
      () => this.#calls.delete(id),
    );
    return call;
  }

  async #connect(id: string, pages: Call["pages"]): Promise<Connection> {
    const { store } = this.options;
    const now = store.now();
    if (!now || !store.has(id) || id === this.#me) throw new Error("This computer is not one of the account");
    if (store.isControlled) throw new Error("This computer is only controlled, and uses no other one");
    // It answers something long on a stream of its own.
    const aside: Events["stream"] = (stream, page) => {
      const to = pages.get(page);
      if (to) stream.onMessage = (data) => to.onMessage(data);
      else stream.close();
    };
    const tryNear = (addresses: string[]) =>
      first(
        addresses.map((address) => this.#dial(id, now, [`ws://${address}/peer`], aside)),
        NEAR_MS,
      );
    const tried = store.addresses(id);
    const found = await tryNear(tried);
    if (found) return found;
    const far = await first([this.#dial(id, now, await relaySocket(now, { to: id }), aside, relayed)], FAR_MS);
    if (!far) throw new Error("The other computer cannot be reached");
    // It has just said where it is, which may be in the same room.
    const near = await tryNear(store.addresses(id).filter((address) => !tried.includes(address)));
    // Not at once: that computer may not have heard yet that this is it, and would take it for gone in between.
    if (near) setTimeout(() => far.close(), NEAR_MS);
    return near ?? far;
  }

  /** `over`: for a socket that does not lead there straight. */
  #dial(
    id: string,
    { identity }: SignedIn,
    [url, protocols]: [url: string, protocols?: string[]],
    stream: Events["stream"],
    over?: typeof relayed,
  ): Try {
    const { promise: ready, resolve, reject } = Promise.withResolvers<Connection>();
    const socket = new WebSocket(url, protocols);
    socket.binaryType = "arraybuffer";
    const { wire, hear } = over?.(socket as Wire) ?? {
      wire: nearWire(socket as Wire, () => socket.bufferedAmount),
      hear: (data: string | Uint8Array) => data,
    };
    let connection: Connection | undefined;
    socket.onopen = () => {
      const on = this.#events(identity.publicKey, () => connection!, { stream, ready: resolve, closed: reject });
      connection = Connection.start(wire, identity, id, this.#about(), on);
    };
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      const heard = hear(plain(data));
      if (heard !== undefined) connection?.hear(heard);
    };
    socket.onclose = ({ code }) => {
      if (code === RelayEnd.off) this.options.onOff();
      if (connection) connection.ended();
      else reject(new Error("Nobody is there"));
    };
    const end = () => {
      (connection ?? socket).close();
      reject(new Error("It took too long"));
    };
    return { ready, end };
  }

  /** Somebody comes. Undefined: nobody may. */
  #answer(wire: Wire, strangers: Set<Connection>): Connection | undefined {
    const { store, serve } = this.options;
    const now = store.now();
    if (!now || strangers.size >= MOST_STRANGERS) return undefined;
    const settled = () => void strangers.delete(connection);
    let device = "";
    const connection: Connection = Connection.answer(
      wire,
      now.identity,
      this.#about(),
      this.#events(now.identity.publicKey, () => connection, {
        ready: (_, id) => {
          device = id;
          settled();
        },
        closed: settled,
        stream: (stream, why) => {
          // As `open` says it. A browser has no node of its own, and one connection for each page.
          const [port, page = ""] = why.split("/");
          serve(stream, { device, port: Number(port) }, (message) => {
            const own = connection.open(page);
            own.send(message);
            own.close();
          });
        },
      }),
      (from) => store.mayCome(from),
    );
    strangers.add(connection);
    return connection;
  }

  /** `me`: this computer, as the other one knows it by this connection. */
  #events(
    me: string,
    connection: () => Connection,
    on: Pick<Events, "stream" | "closed"> & { ready: (connection: Connection, id: string) => void },
  ): Events {
    const { store } = this.options;
    let id: string | undefined;
    return {
      ready: (key, { addresses }) => {
        // Removed or signed out in this moment.
        if (this.#isStopped || this.#me !== me || !store.has(key)) return false;
        id = key;
        this.#live.set(key, (this.#live.get(key) ?? new Set()).add(connection()));
        store.setAddresses(key, addresses);
        void this.#tell();
        on.ready(connection(), key);
        return true;
      },
      stream: on.stream,
      closed: (reason) => {
        on.closed(reason);
        const all = id === undefined ? undefined : this.#live.get(id);
        if (!all?.delete(connection()) || all.size > 0) return;
        this.#live.delete(id!);
        void this.#tell();
      },
    };
  }

  /** The names are encrypted, so it takes a moment. */
  async #tell(): Promise<void> {
    const nth = ++this.#tells;
    const devices = await this.options.devices();
    if (nth !== this.#tells) return;
    const isThere = ({ id, online }: Device) =>
      online || this.#live.has(id) || (!this.#isTold && this.options.store.addresses(id).length > 0);
    this.#list = devices
      .filter(({ id, kind }) => kind === "computer" && id !== this.#me)
      .map((device) => ({
        ...{ id: device.id, name: device.name, online: isThere(device) },
        ...(device.controlled && { controlled: true as const }),
      }))
      .toSorted((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const said = JSON.stringify([this.#me, this.#list]);
    if (said === this.#said) return;
    this.#said = said;
    this.options.onChange();
  }

  #about = (): About => ({ name: this.options.name().slice(0, 100) || "Computer", addresses: this.#addresses() });

  #addresses(): string[] {
    const port = this.#listener?.port;
    return port === undefined ? [] : (this.options.addresses ?? addressesHere)(port);
  }

  /** Opens the port when a computer may come, and closes it when none does. A browser comes through the relay. */
  #listen(): void {
    const others = this.options.store
      .now()
      ?.directory.devices.some(
        ({ certificate: { claims } }) => claims.kind === "computer" && !claims.controlled && claims.id !== this.#me,
      );
    if (this.#isStopped || !others) {
      void this.#listener?.stop();
      this.#listener = undefined;
      return;
    }
    if (this.#listener) return;
    try {
      this.#listener = this.#serve();
    } catch (error) {
      console.warn("Other computers reach this one only through the relay:", error);
    }
  }

  #serve() {
    return Bun.serve<{ connection?: Connection | undefined }>({
      hostname: "0.0.0.0",
      port: this.options.port,
      fetch: (request, server) => {
        // A browser always says from which page it asks, and no page has business here.
        if (new URL(request.url).pathname !== "/peer" || request.headers.has("origin"))
          return new Response("Not found", { status: 404 });
        return server.upgrade(request, { data: {} }) ? undefined : new Response("Not found", { status: 404 });
      },
      websocket: {
        maxPayloadLength: MOST_AT_ONCE,
        // A frame that is left out would end the connection: rather that than a wait without end.
        backpressureLimit: MAX_WAITING_BYTES,
        closeOnBackpressureLimit: true,
        open: (socket) => {
          const bare = {
            send: (data: string | Uint8Array) => void socket.send(data),
            close: () => socket.close(),
          };
          const wire = nearWire(bare, () => socket.getBufferedAmount());
          socket.data.connection = this.#answer(wire, this.#strangers.near);
          if (!socket.data.connection) socket.close();
        },
        message: (socket, message) => socket.data.connection?.hear(plain(message)),
        close: (socket) => socket.data.connection?.ended(),
      },
    });
  }
}

/** The first that is there in time. The others are ended. */
async function first(tries: Try[], ms: number): Promise<Connection | undefined> {
  const end = (but?: Try) => tries.filter((one) => one !== but).forEach((one) => one.end());
  const late = setTimeout(end, ms);
  const found = await Promise.any(tries.map((one) => one.ready.then(() => one))).catch(() => undefined);
  clearTimeout(late);
  end(found);
  return await found?.ready;
}

/**
 * Nobody after this can: what is encrypted does not get shorter. A message stays as it is when a whole value in it is an
 * address with a secret that its name gives away, as that of a tab or of an MCP server may be: see `rounded` in
 * packages/link.
 */
export function pack(bytes: Uint8Array): Uint8Array | undefined {
  const addresses = new TextDecoder().decode(bytes).match(/"https?:\/\/[^"\s\\]+"/g) ?? [];
  if (addresses.some((quoted) => hasSecret(quoted.slice(1, -1)))) return undefined;
  return Bun.deflateSync(bytes as Uint8Array<ArrayBuffer>, { library: "libdeflate" });
}

/** `withoutSecrets` also leaves out a bare # at the end, which is none. */
const hasSecret = (url: string) => URL.canParse(url) && withoutSecrets(url) !== new URL(url).href.replace(/#$/, "");

/** Copied: a socket may use its buffer again, and a frame waits for its turn. */
const plain = (data: string | ArrayBuffer | Uint8Array) => (typeof data === "string" ? data : new Uint8Array(data));

/** This computer's numbers in the networks it is in. */
export const numbersHere = (): string[] =>
  Object.values(networkInterfaces())
    .flatMap((one) => one ?? [])
    .filter(({ family, internal, address }) => family === "IPv4" && !internal && !address.startsWith("169.254."))
    .map(({ address }) => address);

/** Its name in the local network first: that stays when its number changes. */
function addressesHere(port: number): string[] {
  const names = hostname().endsWith(".local") ? [hostname()] : [];
  return [...names, ...numbersHere()].slice(0, 8).map((host) => `${host}:${port}`);
}
