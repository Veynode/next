import { RELAY_PING, RELAY_PONG, type RelayAsk } from "@veynode/protocol";
import { Relay } from "@veynode/relay";
import { DurableObject } from "cloudflare:workers";

import { devicesIn } from "./devices";
import type { Env } from "./index";

/** Kept with a socket: whose it is, and when it opened. */
type Kept = { account: string; opened: number };

/**
 * Has the sockets of one account for the relay. Between two messages it may leave the memory while they stay open, so
 * what a socket is stands in its tags: its kind, and `of:` and the device whose it is.
 */
export class Hub extends DurableObject<Env> {
  readonly #relay = new Relay<WebSocket>({
    all: (kind) => this.ctx.getWebSockets(kind),
    about: (socket) => {
      const [kind = "", of = ""] = this.ctx.getTags(socket);
      // What the pings said is not heard here, and before the first of them there is only when it opened.
      const heard = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime();
      return {
        kind,
        device: of.slice("of:".length),
        isOpen: socket.readyState === WebSocket.OPEN,
        heard: heard ?? keptWith(socket).opened,
        waiting: socket.bufferedAmount,
      };
    },
  });
  /** The last that the computers were told. */
  #told: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(RELAY_PING, RELAY_PONG));
  }

  /** The Worker has made this address itself, of a device that showed who it is. */
  override async fetch(request: Request): Promise<Response> {
    const ask = Object.fromEntries(new URL(request.url).searchParams) as RelayAsk;
    const kind = await this.#relay.ask(ask);
    if (typeof kind === "number") return refuse(kind);
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours, [kind, `of:${ask.from}`]);
    ours.serializeAttachment({ account: ask.account, opened: Date.now() } satisfies Kept);
    this.#relay.opened(kind);
    // Only now, so that a device which was signed out in between is found too.
    this.ctx.waitUntil(this.changed(ask.account, kind.startsWith("line:")));
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** The devices of the account changed: the computers hear it, if it `tells`, and those that are not in it go. */
  changed(account: string, tells = true): Promise<void> {
    // One after the other, or what was read first could be told last.
    const now = this.#told.then(async () => {
      const directory = await devicesIn(this.env.DEVICES).list(account, this.#relay.online());
      this.#relay.changed(directory, tells);
    });
    this.#told = now.catch(() => {});
    return now;
  }

  online(): string[] {
    return this.#relay.online();
  }

  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    this.#relay.heard(socket, message);
  }

  override async webSocketClose(socket: WebSocket, why: number): Promise<void> {
    // One that was accepted by a version up to 0.2.0-beta.3 has none.
    const { account } = keptWith(socket) as Partial<Kept>;
    if (this.#relay.closed(socket, why) && account !== undefined) await this.changed(account);
  }

  override webSocketError(socket: WebSocket): void {
    this.#relay.end(socket);
  }
}

const keptWith = (socket: WebSocket) => socket.deserializeAttachment() as Kept;

/** A browser does not tell its page why there is no connection, only with which code one was closed. */
export function refuse(why: number): Response {
  const { 0: theirs, 1: ours } = new WebSocketPair();
  ours.accept();
  ours.close(why);
  return new Response(null, { status: 101, webSocket: theirs });
}
