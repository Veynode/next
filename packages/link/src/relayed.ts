import { sign, toBase64Url } from "@veynode/crypto";
import { RELAY, RELAY_PROTOCOL, type RelayAsk, relayWords } from "@veynode/protocol";

import type { SignedIn } from "./account-client";
import type { Wire } from "./connection";

/** So much may be on its way: what the line takes in one round trip, and in so long besides. */
const AHEAD_MS = 200;
const FIRST = 64 * 1024;
const LEAST = 16 * 1024;
const MOST = 2 * 1024 * 1024;
/** So often it lets the line run empty for once, to see how long a round trip takes without a queue. */
const LOOK_MS = 10_000;
/** The same when round trips take longer than its own queue explains: a phone may have left the Wi-Fi. */
const LOOK_SOON_MS = 2000;
/** On a slow line a long frame would hold up what is typed, and look like silence. A picture of a screen stays whole. */
const LONG = 64 * 1024;
const PART = 16 * 1024;
/** The other end hears what has come after so much, or so long after the first of it. */
const TELL = 256 * 1024;
const TELL_MS = 50;

/** With what to open a socket for this. It is good for this one thing. `at`: where the gateway is, if not as it says. */
export async function relaySocket(
  { gateway, account, identity, directory }: Pick<SignedIn, "gateway" | "account" | "identity" | "directory">,
  ask: Pick<RelayAsk, "to" | "answer"> = {},
  at = gateway,
): Promise<[url: string, protocols: string[]]> {
  const time = Date.now();
  const whole = { account, from: identity.publicKey, ...ask };
  const words = (text: string) => new TextEncoder().encode(text);
  const proof = await sign(identity.privateKey, words(relayWords(whole, time)));
  const query = new URLSearchParams({ ...whole, at: String(time), proof }).toString();
  const url = at.replace(/^http/, "ws") + RELAY;
  return directory.relayProtocol ? [url, [RELAY_PROTOCOL, toBase64Url(words(query))]] : [`${url}?${query}`, []];
}

/**
 * The wire over a relay, which passes on what it gets and keeps what the other end does not take: with no end to it, it
 * would run out of memory. So each end says how many bytes it has had, as a text of digits, and no more than a window is
 * on its way. A connection says its first words as text and all else as bytes, so the two do not meet.
 *
 * What is on its way cannot be overtaken any more, and what waits for room here can. So the window is no larger than the
 * line needs to be busy.
 */
export function relayed(socket: Wire): {
  wire: Wire;
  hear: (data: string | Uint8Array) => string | Uint8Array | undefined;
} {
  let window = FIRST;
  let sent = 0;
  /** How much of that the other end has. */
  let taken = 0;
  /** Of each frame on its way when it was sent, and what was sent and taken then. */
  const underway: { at: number; sent: number; taken: number; isAlone: boolean }[] = [];
  /** How long a frame and the word of it take when nothing is before them, and when one last went like that. */
  let trip = Infinity;
  let alone = performance.now();
  let looksAfter = LOOK_MS;
  /** What waits for room goes on with this. */
  let waits: (() => void) | undefined;

  let came = 0;
  let late: ReturnType<typeof setTimeout> | undefined;
  const tell = () => {
    clearTimeout(late);
    late = undefined;
    socket.send(String(came));
    came = 0;
  };

  const goOn = () => {
    waits?.();
    waits = undefined;
  };
  // The last frame may go beyond it, or a small window would never show that the line could take more.
  const hasRoom = () => sent - taken < (performance.now() - alone > looksAfter ? 1 : window);
  const heard = (bytes: number) => {
    taken += bytes;
    const now = performance.now();
    let last;
    while (underway[0] && underway[0].sent <= taken) {
      last = underway.shift()!;
      if (last.isAlone) trip = now - last.at;
    }
    if (last) {
      const ms = now - last.at;
      const took = taken - last.taken;
      trip = Math.min(trip, ms);
      looksAfter = ms > trip + 1.2 * AHEAD_MS ? LOOK_SOON_MS : LOOK_MS;
      // Only when the line had enough to do it shows how fast it is.
      if (waits) {
        const fits = (took / ms) * (trip + AHEAD_MS);
        // As long as nothing queues up on the way it could take more.
        const isFree = ms < trip + AHEAD_MS / 2;
        window = Math.min(MOST, Math.max(LEAST, isFree ? Math.max(window, 2 * took) : fits));
      }
    }
    if (hasRoom()) goOn();
  };
  return {
    wire: {
      part: (bytes) => (bytes > LONG ? PART : LONG),
      room: () => {
        if (hasRoom()) return undefined;
        return new Promise((resolve) => (waits = resolve));
      },
      send: (data) => {
        if (typeof data !== "string") {
          const at = performance.now();
          const isAlone = sent === taken;
          if (isAlone) alone = at;
          sent += data.length;
          underway.push({ at, sent, taken, isAlone });
        }
        socket.send(data);
      },
      close: () => {
        clearTimeout(late);
        goOn();
        socket.close();
      },
    },
    /** What came, if it is for the connection. */
    hear: (data) => {
      if (typeof data === "string") {
        if (!/^\d{1,9}$/.test(data)) return data;
        // It cannot have had more than there was.
        heard(Math.min(Number(data), sent - taken));
        return undefined;
      }
      came += data.length;
      if (came >= TELL) tell();
      else late ??= setTimeout(tell, TELL_MS);
      return data;
    },
  };
}
