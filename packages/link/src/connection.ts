import { answerHandshake, concat, type Identity, type Session, startHandshake } from "@veynode/crypto";
import { z } from "zod";

import { ADDRESS } from "./invite";

/** What a connection needs of a socket. The one who has the socket hands on what comes, to `hear` and `ended`. */
export type Wire = {
  send(data: string | Uint8Array): void;
  close(): void;
  /** How much of a message this long goes in one frame, where a long frame would hold up the others. */
  part?: (bytes: number) => number;
  /** A promise when it takes no more now, until it does. */
  room?: () => Promise<void> | undefined;
};

const about = z.object({
  name: z.string().min(1).max(100),
  /** Where it can be reached now, as `host:port`. Empty while it takes no connections. */
  addresses: z.array(z.string().regex(ADDRESS)).max(16),
});
/** What a computer says of itself, first of all. */
export type About = z.infer<typeof about>;

/** What a WebSocket would be, inside a connection. */
export type Stream = {
  send(data: string | Uint8Array): void;
  close(): void;
  onMessage: (data: string | Uint8Array) => void;
  onClose: () => void;
};

export type Events = {
  /** The other computer is there and is who it says. Answers whether it may stay. */
  ready: (key: string, about: About) => boolean;
  /** It opened a stream. `why`: what for. */
  stream: (stream: Stream, why: string) => void;
  /** It does not know this computer any more. */
  forgotten: () => void;
  closed: (reason: Error) => void;
};

const Kind = { about: 0, open: 1, text: 2, binary: 3, close: 4, ping: 5, forget: 6 } as const;
/** `[u8 kind][u32 stream][payload]` */
const HEAD = 5;
/** On the kind of a frame: the next one of its stream goes on where it ends. */
const PART = 0x80;
const PART_BYTES = 1024 * 1024;
/** No frame is longer, so a wire can refuse what is: a stranger too could send it. */
export const MOST_AT_ONCE = 2 * PART_BYTES;
/** What a stream sends before it is the next one's turn. */
const TURN_BYTES = 16 * 1024;
/** Of one message, all its parts together. */
const MOST_BYTES = 256 * 1024 * 1024;
/** What may wait here for a computer that takes it slowly. With more it will not catch up. */
const MOST_WAITING = MOST_BYTES + 4 * PART_BYTES;

const HANDSHAKE_MS = 10_000;
/** Until there is a session the other side is a stranger, and has nothing long to say. */
const MAX_FROM_STRANGER = 8000;
const PING_MS = 15_000;
const QUIET_MS = 40_000;

const nothing = new Uint8Array();
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class Connection {
  #session: Session | undefined;
  /** What the handshake makes of the next text; undefined when none is due. */
  #handshake: ((message: unknown) => Promise<void>) | undefined;
  readonly #streams = new Map<number, Stream>();
  /** What has come of a message that is not whole yet, by stream. */
  readonly #parts = new Map<number, { bytes: number; all: Uint8Array[] }>();
  /** The frames that were not sent yet, by stream, the next one first. */
  readonly #waiting = new Map<number, Uint8Array[]>();
  #waits = 0;
  #isSending = false;
  #nextStream: number;
  #key = "";
  #ready = false;
  #closed = false;
  #heardAt = Date.now();
  /** Frames are sealed, sent and opened one after another. */
  #sealing = Promise.resolve();
  #hearing = Promise.resolve();
  readonly #late: ReturnType<typeof setTimeout>;
  #ping: ReturnType<typeof setInterval> | undefined;

  private constructor(
    private readonly wire: Wire,
    private readonly me: About,
    private readonly on: Events,
    private readonly started: boolean,
  ) {
    // The two sides never pick the same number.
    this.#nextStream = started ? 1 : 2;
    this.#late = setTimeout(() => this.#end(new Error("The other computer does not answer")), HANDSHAKE_MS);
  }

  /** Begins on an open wire with the computer `key`. `invitation`: the secret it gave. */
  static start(wire: Wire, identity: Identity, key: string, me: About, on: Events, invitation?: Uint8Array) {
    const connection = new Connection(wire, me, on, true);
    connection.#key = key;
    void startHandshake(identity, key, invitation).then(({ hello, finish }) => {
      connection.#handshake = async (message) => connection.#begin(await finish(message));
      if (!connection.#closed) wire.send(JSON.stringify(hello));
    });
    return connection;
  }

  /** Waits on a new wire for who comes. `admits` is that of `answerHandshake`. */
  static answer(wire: Wire, identity: Identity, me: About, on: Events, admits: Parameters<typeof answerHandshake>[2]) {
    const connection = new Connection(wire, me, on, false);
    connection.#handshake = async (message) => {
      const { from, reply, session } = await answerHandshake(identity, message, admits);
      connection.#key = from;
      if (connection.#closed) return;
      wire.send(JSON.stringify(reply));
      connection.#begin(session);
    };
    return connection;
  }

  /** Something came on the wire. */
  hear(data: string | Uint8Array): void {
    this.#heardAt = Date.now();
    if (!this.#session && data.length > MAX_FROM_STRANGER) return this.#end(new Error("Not a handshake"));
    this.#hearing = this.#hearing
      .then(async () => {
        if (this.#closed) return;
        if (typeof data !== "string") {
          if (!this.#session) throw new Error("Not a handshake");
          return this.#take(await this.#session.open(data));
        }
        const handshake = this.#handshake;
        if (!handshake) throw new Error("Not a frame");
        this.#handshake = undefined;
        await handshake(JSON.parse(data));
      })
      .catch((error: unknown) => this.#end(error instanceof Error ? error : new Error(String(error))));
  }

  /** The wire is gone. What came before that is still heard. */
  ended(): void {
    this.#hearing = this.#hearing.then(() => this.#end(new Error("The connection was lost")));
  }

  open(why: string): Stream {
    const id = this.#nextStream;
    this.#nextStream += 2;
    this.#send(Kind.open, id, encoder.encode(why));
    return this.#stream(id);
  }

  /** Tells the other computer that it is not known here any more, and closes. */
  forget(): void {
    // Before all that waits, and also when it takes nothing: it has to go.
    if (this.#session) void this.#seal(this.#session, frameOf(Kind.forget, 0, nothing)).then(() => this.close());
    else this.close();
  }

  close(): void {
    this.#end(new Error("The connection was closed"));
  }

  #begin(session: Session): void {
    if (this.#closed) return;
    this.#session = session;
    this.#send(Kind.about, 0, encoder.encode(JSON.stringify(this.me)));
    this.#ping = setInterval(() => {
      if (Date.now() - this.#heardAt > QUIET_MS) this.#end(new Error("The other computer has gone quiet"));
      else this.#send(Kind.ping, 0, nothing);
    }, PING_MS);
  }

  #take(frame: Uint8Array): void {
    if (this.#closed) return;
    const [kind = 0] = frame;
    const id = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint32(1);
    const part = frame.subarray(HEAD);
    if (kind & PART) return this.#keep(id, part);
    const before = this.#parts.get(id);
    this.#parts.delete(id);
    const payload = before ? concat(...before.all, part) : part;
    if (!this.#ready) {
      if (kind !== Kind.about) throw new Error("It did not say who it is");
      const said = about.parse(JSON.parse(decoder.decode(payload)));
      clearTimeout(this.#late);
      this.#ready = true;
      if (!this.on.ready(this.#key, said)) this.close();
      return;
    }
    const stream = this.#streams.get(id);
    switch (kind) {
      case Kind.ping:
        // A browser lets the timers of a tab out of sight run once a minute, which is too seldom for the other side. It
        // still hears at once. Only one side answers, or it would never end.
        if (this.started) this.#send(Kind.ping, 0, nothing);
        return;
      case Kind.open:
        if (stream || id % 2 === this.#nextStream % 2) throw new Error("This stream is not theirs to open");
        return this.on.stream(this.#stream(id), decoder.decode(payload));
      // One that was closed here a moment ago may still get some.
      case Kind.text:
        return stream?.onMessage(decoder.decode(payload));
      case Kind.binary:
        return stream?.onMessage(payload);
      case Kind.close:
        this.#streams.delete(id);
        return stream?.onClose();
      case Kind.forget:
        this.on.forgotten();
        return this.close();
    }
  }

  #keep(id: number, part: Uint8Array): void {
    // One that was closed here a moment ago.
    if (!this.#streams.has(id)) return;
    const parts = this.#parts.get(id) ?? { bytes: 0, all: [] };
    this.#parts.set(id, parts);
    parts.all.push(part);
    parts.bytes += part.length;
    if (parts.bytes > MOST_BYTES) throw new Error("It sent too much at once");
  }

  #stream(id: number): Stream {
    const stream: Stream = {
      send: (data) => {
        if (this.#streams.get(id) !== stream) return;
        if (typeof data === "string") this.#send(Kind.text, id, encoder.encode(data));
        else this.#send(Kind.binary, id, data);
      },
      close: () => {
        if (this.#streams.get(id) !== stream) return;
        this.#streams.delete(id);
        this.#parts.delete(id);
        this.#send(Kind.close, id, nothing);
      },
      onMessage: () => {},
      onClose: () => {},
    };
    this.#streams.set(id, stream);
    return stream;
  }

  #send(kind: number, id: number, payload: Uint8Array): void {
    const session = this.#session;
    if (!session || this.#closed) return;
    const part = this.wire.part?.(payload.length) ?? PART_BYTES;
    const frames = this.#waiting.get(id) ?? [];
    this.#waiting.set(id, frames);
    // A chat with many pictures is one message. The other side would hear nothing else until all of it is there.
    let at = 0;
    for (; payload.length - at > part; at += part)
      frames.push(frameOf(kind | PART, id, payload.subarray(at, at + part)));
    frames.push(frameOf(kind, id, payload.subarray(at)));
    this.#waits += payload.length;
    if (this.#waits > MOST_WAITING) this.#end(new Error("The other computer is too slow"));
    else if (!this.#isSending) void this.#sendAll(session);
  }

  /** The streams take turns: so what is typed in one does not wait for a file in another. */
  async #sendAll(session: Session): Promise<void> {
    this.#isSending = true;
    // One with more to say is put back at the end, where this comes to it again.
    for (const [id, frames] of this.#waiting) {
      // One long frame, or the short ones together.
      let left = TURN_BYTES;
      do {
        await this.wire.room?.();
        if (this.#closed) return;
        const frame = frames.shift()!;
        left -= frame.length;
        this.#waits -= frame.length - HEAD;
        await this.#seal(session, frame);
      } while (frames[0] && frames[0].length <= left);
      this.#waiting.delete(id);
      if (frames.length > 0) this.#waiting.set(id, frames);
    }
    this.#isSending = false;
  }

  #seal(session: Session, frame: Uint8Array): Promise<void> {
    return (this.#sealing = this.#sealing
      .then(async () => {
        const sealed = await session.seal(frame);
        if (!this.#closed) this.wire.send(sealed);
      })
      .catch(() => this.#end(new Error("The connection was lost"))));
  }

  #end(reason: Error): void {
    if (this.#closed) return;
    this.#closed = true;
    clearTimeout(this.#late);
    clearInterval(this.#ping);
    this.wire.close();
    const streams = [...this.#streams.values()];
    this.#streams.clear();
    this.#parts.clear();
    this.#waiting.clear();
    for (const stream of streams) stream.onClose();
    this.on.closed(reason);
  }
}

/** Copied: a program may use its buffer again. */
function frameOf(kind: number, id: number, payload: Uint8Array): Uint8Array {
  const frame = new Uint8Array(HEAD + payload.length);
  frame[0] = kind;
  new DataView(frame.buffer).setUint32(1, id);
  frame.set(payload, HEAD);
  return frame;
}
