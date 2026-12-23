import { type Identity, sign } from "@veynode/crypto";
import { RELAY, type RelayAsk, relayWords } from "@veynode/protocol";

import type { Wire } from "./connection";

/** So much may be on its way. A picture of a screen is far smaller, and a frame of the longest kind still fits. */
const WINDOW = 2 * 1024 * 1024;
/** The other end hears after so much that it has come. */
const TELL = WINDOW / 8;
/** What may wait here for an end that takes it slowly. More is a connection that will not catch up. */
const MOST_WAITING = 260 * 1024 * 1024;

/** Where to open a socket for this, under the address of that account service. It is good for this one thing. */
export async function relayPath(service: string, { publicKey, privateKey }: Identity, ask: Omit<RelayAsk, "from">) {
  const at = Date.now();
  const whole = { from: publicKey, ...ask };
  const proof = await sign(privateKey, new TextEncoder().encode(relayWords(service, whole, at)));
  const query = new URLSearchParams({ ...whole, at: String(at), proof });
  return `${RELAY}?${query}`;
}

/**
 * The wire over a relay, which passes on what it gets and keeps what the other end does not take: with no end to it, it
 * would run out of memory. So each end says how many bytes it has had, as a text of digits, and no more than a window is
 * on its way. A connection says its first words as text and all else as bytes, so the two do not meet.
 */
export function relayed(socket: Wire): {
  wire: Wire;
  hear: (data: string | Uint8Array) => string | Uint8Array | undefined;
} {
  const waiting: Uint8Array[] = [];
  let waits = 0;
  let underway = 0;
  let came = 0;
  const flush = () => {
    for (let next = waiting[0]; next && (underway === 0 || underway + next.length <= WINDOW); next = waiting[0]) {
      waiting.shift();
      waits -= next.length;
      underway += next.length;
      socket.send(next);
    }
  };
  return {
    wire: {
      send: (data) => {
        if (typeof data === "string") return socket.send(data);
        waiting.push(data);
        waits += data.length;
        flush();
        if (waits > MOST_WAITING) socket.close();
      },
      close: () => socket.close(),
    },
    /** What came, if it is for the connection. */
    hear: (data) => {
      if (typeof data === "string") {
        if (!/^\d{1,9}$/.test(data)) return data;
        underway = Math.max(0, underway - Number(data));
        flush();
        return undefined;
      }
      came += data.length;
      if (came >= TELL) {
        socket.send(String(came));
        came = 0;
      }
      return data;
    },
  };
}
