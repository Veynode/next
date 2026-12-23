import { RELAY_PING, RELAY_PING_MS, RELAY_PONG, RelayEnd, type RelayNews } from "@veynode/protocol";
import { DurableObject } from "cloudflare:workers";

import { devicesOf } from "./accounts";
import type { Env } from "./index";

/** A connection says at most 1 MiB in one message, and what its encryption adds. */
const MOST_BYTES = 2 * 1024 * 1024;
/** What may wait here for an end that takes it slowly. The ends keep to less themselves (`relayed` in packages/link). */
const MOST_WAITING = 4 * 1024 * 1024;
/** And for all ends together: the memory that holds it is 128 MB. */
const MOST_IN_ALL = 48 * 1024 * 1024;
/** With less than this waiting for it, an end is not the slow one. */
const A_LITTLE = MOST_WAITING / 16;
/** Each page that is open calls each computer. */
const MOST_CALLS = 64;
/** Of one device, so that it leaves room for the others. */
const MOST_OF_ONE = 48;
const ANSWER_MS = 10_000;

type Ringing = { from: string; to: string; answered: (there: boolean) => void };

/**
 * The relay for the devices of one account: it passes what one says to the other as it is, and can read none of it.
 * Between two messages it may leave the memory while its sockets stay open, so what they are is in their tags: `line:` and
 * a computer, or `call:` and a call, and `of:` and the device whose socket it is.
 */
export class Hub extends DurableObject<Env> {
  /** Only as long as the caller's request is open, and that keeps this in memory. */
  readonly #ringing = new Map<string, Ringing>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(RELAY_PING, RELAY_PONG));
  }

  /** The Worker has made this address itself, of a device that showed who it is. */
  override async fetch(request: Request): Promise<Response> {
    const { account = "", from = "", to, answer } = Object.fromEntries(new URL(request.url).searchParams);
    const response = to ? await this.#call(from, to) : answer ? this.#answer(from, answer) : this.#line(from);
    // Only now, so that a device which was signed out in between is found too.
    this.ctx.waitUntil(this.changed(account, !to && !answer));
    return response;
  }

  /** Somebody signed in or out: the computers hear who is left, if they need to, and the others go. */
  async changed(account: string, tells = true): Promise<void> {
    const devices = await devicesOf(this.env.ACCOUNTS, account);
    for (const socket of this.ctx.getWebSockets()) {
      const [kind, device] = this.#tagsOf(socket);
      if (!devices.includes(device)) this.#end(socket, RelayEnd.signedOut);
      else if (tells && kind.startsWith("line:") && isOpen(socket)) tell(socket, { devices });
    }
  }

  /** The computers that can be called. */
  online(): string[] {
    return this.ctx
      .getWebSockets()
      .filter((socket) => this.#tagsOf(socket)[0].startsWith("line:") && this.#isThere(socket))
      .map((socket) => this.#tagsOf(socket)[1]);
  }

  #line(device: string): Response {
    for (const old of this.ctx.getWebSockets(`line:${device}`)) old.close(RelayEnd.replaced);
    return this.#accept(`line:${device}`, device);
  }

  /** The caller's socket opens when the other one is there: so nothing it says is lost, and nothing has to be kept here. */
  async #call(from: string, to: string): Promise<Response> {
    const line = this.ctx.getWebSockets(`line:${to}`).find((socket) => this.#isThere(socket));
    if (!line) return refuse(RelayEnd.off);
    // Without those whose network went: they may be here for long after they were closed.
    const open = this.ctx
      .getWebSockets()
      .filter(isOpen)
      .map((socket) => this.#tagsOf(socket));
    const calls = new Set(open.flatMap(([kind]) => (kind.startsWith("call:") ? [kind] : [])));
    const ringing = [...this.#ringing.values()];
    const own = [...open.map(([, device]) => device), ...ringing.map((one) => one.from)].filter((one) => one === from);
    if (own.length >= MOST_OF_ONE || calls.size + ringing.length >= MOST_CALLS) return refuse(RelayEnd.busy);
    const call = crypto.randomUUID();
    const there = await new Promise<boolean>((resolve) => {
      const late = setTimeout(resolve, ANSWER_MS, false);
      const answered = (there: boolean) => {
        // It would keep this in memory.
        clearTimeout(late);
        resolve(there);
      };
      this.#ringing.set(call, { from, to, answered });
      tell(line, { call });
    });
    this.#ringing.delete(call);
    return there ? this.#accept(`call:${call}`, from) : refuse(RelayEnd.off);
  }

  #answer(from: string, call: string): Response {
    const ringing = this.#ringing.get(call);
    if (ringing?.to !== from) return refuse(RelayEnd.over);
    this.#ringing.delete(call);
    const response = this.#accept(`call:${call}`, from);
    ringing.answered(true);
    return response;
  }

  /** A computer that went to sleep does not close its line. */
  #isThere(line: WebSocket): boolean {
    const heard =
      this.ctx.getWebSocketAutoResponseTimestamp(line)?.getTime() ?? (line.deserializeAttachment() as number);
    return isOpen(line) && Date.now() - heard < 2.5 * RELAY_PING_MS;
  }

  #accept(kind: string, device: string): Response {
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours, [kind, `of:${device}`]);
    ours.serializeAttachment(Date.now());
    return new Response(null, { status: 101, webSocket: theirs });
  }

  #tagsOf(socket: WebSocket): [kind: string, device: string] {
    const [kind = "", of = ""] = this.ctx.getTags(socket);
    return [kind, of.slice("of:".length)];
  }

  #otherEnd(socket: WebSocket): WebSocket | undefined {
    const [kind] = this.#tagsOf(socket);
    if (!kind.startsWith("call:")) return undefined;
    return this.ctx.getWebSockets(kind).find((one) => one !== socket && isOpen(one));
  }

  #end(socket: WebSocket, why: number): void {
    this.#otherEnd(socket)?.close(RelayEnd.over);
    socket.close(why);
  }

  // Not async: the messages have to go on in their order.
  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    const other = this.#otherEnd(socket);
    const size = typeof message === "string" ? message.length : message.byteLength;
    if (!other || size > MOST_BYTES) return this.#end(socket, RelayEnd.over);
    if (this.#isSlow(other)) {
      other.close(RelayEnd.slow);
      return socket.close(RelayEnd.slow);
    }
    other.send(message);
  }

  #isSlow({ bufferedAmount }: WebSocket): boolean {
    if (bufferedAmount < A_LITTLE) return false;
    if (bufferedAmount > MOST_WAITING) return true;
    return this.ctx.getWebSockets().reduce((all, socket) => all + socket.bufferedAmount, 0) > MOST_IN_ALL;
  }

  override webSocketClose(socket: WebSocket): void {
    this.#end(socket, RelayEnd.over);
  }

  override webSocketError(socket: WebSocket): void {
    this.#end(socket, RelayEnd.over);
  }
}

const isOpen = (socket: WebSocket) => socket.readyState === WebSocket.OPEN;
const tell = (line: WebSocket, news: RelayNews) => line.send(JSON.stringify(news));

/** A browser does not tell its page why there is no connection, only with which code one was closed. */
export function refuse(why: number): Response {
  const { 0: theirs, 1: ours } = new WebSocketPair();
  ours.accept();
  ours.close(why);
  return new Response(null, { status: 101, webSocket: theirs });
}
