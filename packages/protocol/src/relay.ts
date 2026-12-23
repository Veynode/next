import { z } from "zod";

/** Where the relay is, under the address of the account service. */
export const RELAY = "/api/relay";

/**
 * Why the relay closes a socket. Refusing one with a status would tell a browser nothing, so it takes each and closes it.
 * They only grow: a computer may be older than the relay.
 */
export const RelayEnd = {
  /** The other end went. */
  over: 4000,
  signedOut: 4401,
  /** That computer has no line: it is off, or does not want to be reached. */
  off: 4404,
  /** It did not take what was sent to it. */
  slow: 4408,
  /** The same computer has a newer line. */
  replaced: 4409,
  busy: 4429,
  /** The relay has a problem of its own. */
  broken: 4503,
} as const;

/** What a computer sends on its line, so that both know it is there, and what comes back. */
export const RELAY_PING = "ping";
export const RELAY_PONG = "pong";
/** This often, in ms. After two and a half of them the other end is gone. */
export const RELAY_PING_MS = 30_000;

/**
 * What a device asks of the relay. With neither `to` nor `answer` it is a computer's line, on which it hears of calls.
 * `to`: a call to that device. `answer`: the call that this computer was told of.
 */
export type RelayAsk = { from: string; to?: string; answer?: string };

/** What a device signs to show that it asks this itself, at `at` (ms), of the service at that address. */
export const relayWords = (service: string, { from, to = "", answer = "" }: RelayAsk, at: number): string =>
  JSON.stringify(["veynode-relay", service, from, to, answer, at]);

/** What a computer hears on its line: a call, or which devices are signed in to its account now. */
export const relayNews = z.union([
  z.object({ call: z.string().regex(/^[\w-]{1,64}$/) }),
  z.object({ devices: z.array(z.string().max(100)).max(1000) }),
]);
export type RelayNews = z.infer<typeof relayNews>;
