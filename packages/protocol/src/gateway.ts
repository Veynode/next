/*
 * What is known of a gateway without a schema. The first script of the web app has some of it, so nothing here imports
 * zod, which would bring its 83 kB there: what checks a message is in `account.ts` and `relay.ts`.
 */

/** The gateway for whoever has none of their own. */
export const GATEWAY = "https://app.veynode.com";
/** Where that was up to 0.2.3. The same one still answers there. */
export const GATEWAY_BEFORE = "https://veynode.com/next";

/** For a computer, which can ask either: a page asks only where it is from. */
export const currentGateway = (gateway: string): string => (gateway === GATEWAY_BEFORE ? GATEWAY : gateway);

/** Where the relay is, under the address of the gateway. */
export const RELAY = "/api/relay";

/**
 * Before what a device asks of the relay and has signed, in base64url, as the protocols of its socket: a browser sets no
 * other header, and an address ends up in logs. Versions up to 0.2.0-beta.27 have it in the address.
 */
export const RELAY_PROTOCOL = "veynode-relay";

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
export type RelayAsk = { account: string; from: string; to?: string; answer?: string };

/** What a device signs to show that it asks this itself, at `at` (ms). It has another key at each gateway. */
export const relayWords = ({ account, from, to = "", answer = "" }: RelayAsk, at: number): string =>
  JSON.stringify(["veynode-relay-2", account, from, to, answer, at]);
