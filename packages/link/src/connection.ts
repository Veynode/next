import { answerHandshake, concat, type Identity, type Session, startHandshake } from "@veynode/crypto";
import { z } from "zod";

/** `host:port`, and nothing that could make another address of it. */
const ADDRESS = /^[\w.-]{1,200}:\d{1,5}$/;

/** What a connection needs of a socket. The one who has the socket hands on what comes, to `hear` and `ended`. */
export type Wire = {
  send(data: string | Uint8Array): void;
  close(): void;
  /** How much of a message this long goes in one frame, where a long frame would hold up the others. */
  part?: (bytes: number) => number;
  /** A promise when it takes no more now, until it does. */
  room?: () => Promise<void> | undefined;
  /** Makes it shorter (`deflate-raw`), where the line is slow enough to be worth it. Undefined: this one is to stay. */
  pack?: (bytes: Uint8Array) => Uint8Array | undefined;
};

const about = z.object({
  name: z.string().min(1).max(100),
  /** Where it can be reached now, as `host:port`. Empty while it takes no connections. */
  addresses: z.array(z.string().regex(ADDRESS)).max(16),
  /** The longest message it takes packed, as long as it was before. Without it none: it is older, or cannot. */
  unpacks: z.number().optional(),
});
/** What a computer says of itself, first of all. */
export type About = z.infer<typeof about>;

/** What a WebSocket would be, inside a connection. */
export type Stream = {
  /** `packs`: it gets shorter by packing, as text does and a picture does not. */
  send(data: string | Uint8Array, packs?: boolean): void;
  close(): void;
  onMessage: (data: string | Uint8Array) => void;
  onClose: () => void;
};

export type Events = {
  /** The other computer is there and is who it says. Answers whether it may stay. */
  ready: (key: string, about: About) => boolean;
  /** It opened a stream. `why`: what for. */
  stream: (stream: Stream, why: string) => void;
  closed: (reason: Error) => void;
};

const Kind = { about: 0, open: 1, text: 2, binary: 3, close: 4, ping: 5 } as const;
/** `[u8 kind][u32 stream][payload]` */
const HEAD = 5;
/** On the kind of a frame: the next one of its stream goes on where it ends. */
const PART = 0x80;
/** On the kind of all frames of a text or bytes that were packed, each message by itself, and are `rounded`. */
const PACKED = 0x40;
const PART_BYTES = 1024 * 1024;
/** No frame is longer, so a wire can refuse what is: a stranger too could send it. */
export const MOST_AT_ONCE = 2 * PART_BYTES;
/** What a stream sends before it is the next one's turn. */
const TURN_BYTES = 16 * 1024;
/** Of one message, all its parts together. */
const MOST_BYTES = 256 * 1024 * 1024;
/** What may wait here for a computer that takes it slowly. With more it will not catch up. */
const MOST_WAITING = MOST_BYTES + 4 * PART_BYTES;
/** What is shorter fits in the same few packets either way. */
const LEAST_PACKED = 1024;
/** What is packed is as long as a multiple of this, or of a sixteenth of itself where that is more. */
const LEAST_STEP = 1024;
/** How long it was before that: comes first. */
const LENGTH = 4;
/** It is packed in one go, and nothing else is done meanwhile. More must not come out of what is unpacked either. */
const MOST_PACKED = 4 * 1024 * 1024;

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
  /** What the other side says of itself in `unpacks`. */
  #unpacks = 0;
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

  /** Begins on an open wire with the computer `key`. */
  static start(wire: Wire, identity: Identity, key: string, me: About, on: Events) {
    const connection = new Connection(wire, me, on, true);
    connection.#key = key;
    void startHandshake(identity, key).then(({ hello, finish }) => {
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
          return await this.#take(await this.#session.open(data));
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

  close(): void {
    this.#end(new Error("The connection was closed"));
  }

  #begin(session: Session): void {
    if (this.#closed) return;
    this.#session = session;
    this.#send(
      Kind.about,
      0,
      encoder.encode(JSON.stringify({ ...this.me, unpacks: canUnpack() ? MOST_PACKED : undefined })),
    );
    this.#ping = setInterval(() => {
      if (Date.now() - this.#heardAt > QUIET_MS) this.#end(new Error("The other computer has gone quiet"));
      else this.#send(Kind.ping, 0, nothing);
    }, PING_MS);
  }

  async #take(frame: Uint8Array): Promise<void> {
    if (this.#closed) return;
    const [kind = 0] = frame;
    const id = new DataView(frame.buffer, frame.byteOffset, frame.byteLength).getUint32(1);
    const part = frame.subarray(HEAD);
    if (kind & PART) return this.#keep(id, part);
    const before = this.#parts.get(id);
    this.#parts.delete(id);
    let payload = before ? concat(...before.all, part) : part;
    if (!this.#ready) {
      if (kind !== Kind.about) throw new Error("It did not say who it is");
      const said = about.parse(JSON.parse(decoder.decode(payload)));
      clearTimeout(this.#late);
      this.#ready = true;
      this.#unpacks = said.unpacks ?? 0;
      if (!this.on.ready(this.#key, said)) this.close();
      return;
    }
    if (kind & PACKED) {
      // Of one that was closed here on the way only the end is left, which does not unpack.
      if (!this.#streams.has(id)) return;
      payload = await unpacked(payload);
    }
    // It may have been closed meanwhile.
    const stream = this.#streams.get(id);
    switch (kind & ~PACKED) {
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
      send: (data, packs = typeof data === "string") => {
        if (this.#streams.get(id) !== stream) return;
        const [kind, bytes] = typeof data === "string" ? [Kind.text, encoder.encode(data)] : [Kind.binary, data];
        const isWorthIt = packs && bytes.length >= LEAST_PACKED && bytes.length <= Math.min(this.#unpacks, MOST_PACKED);
        const packed = isWorthIt ? this.wire.pack?.(bytes) : undefined;
        // Also when it got no shorter: that would tell something of it.
        if (packed) this.#send(kind | PACKED, id, rounded(packed));
        else this.#send(kind, id, bytes);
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

/** Safari before 16.4 does not. */
function canUnpack(): boolean {
  try {
    return Boolean(new DecompressionStream("deflate-raw"));
  } catch {
    return false;
  }
}

/**
 * Whoever passes it on sees how long it is. Packed, a message is some bytes shorter when what a stranger wrote in it is
 * also elsewhere in it, such as in a secret: so its length is one of a few. By chance it would be another one each time,
 * and the mean of many would tell.
 */
function rounded(packed: Uint8Array): Uint8Array {
  const bytes = LENGTH + packed.length;
  const step = Math.max(LEAST_STEP, 2 ** Math.floor(Math.log2(bytes)) / 16);
  const all = new Uint8Array(Math.ceil(bytes / step) * step);
  new DataView(all.buffer).setUint32(0, packed.length);
  all.set(packed, LENGTH);
  return all;
}

/** `all`: as `rounded` made it. */
async function unpacked(all: Uint8Array): Promise<Uint8Array> {
  const length = new DataView(all.buffer, all.byteOffset, all.byteLength).getUint32(0);
  const packed = all.subarray(LENGTH, LENGTH + length);
  const parts: Uint8Array[] = [];
  let bytes = 0;
  const stream = new Blob([packed as Uint8Array<ArrayBuffer>]).stream();
  const reader = stream.pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    bytes += read.value.length;
    if (bytes > MOST_PACKED) {
      void reader.cancel();
      throw new Error("It sent too much at once");
    }
    parts.push(read.value);
  }
  return concat(...parts);
}
