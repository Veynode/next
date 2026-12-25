import { fromBase64Url } from "@veynode/crypto";
import { deviceRequests, RELAY, RELAY_PROTOCOL, type RelayAsk, RelayEnd } from "@veynode/protocol";
import type { z } from "zod";

import { type Accounts, isAsked } from "./accounts";
import { emailIn, record } from "./audit";
import type { Devices, Member } from "./devices";
import { Refusal } from "./refusal";

/** A list of devices that were removed can be long. */
const MOST_LETTERS = 64 * 1024;
/** Nothing here is a page, whatever a browser takes it for. */
const HEADERS = {
  "cache-control": "no-store",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "x-content-type-options": "nosniff",
};

/** How a program from before removes a device: with the token of its session, which none gets any more. */
const BEFORE = ["/api/auth/list-sessions", "/api/auth/revoke-session", "/api/devices/remove"];

export type GatewayOptions = {
  accounts: Accounts;
  devices: Devices;
  /** The relay for one account, wherever its sockets are. */
  relay: (account: string) => { online(): Promise<string[]>; changed(): Promise<void> };
  /** Where its web app is, if that is not where requests seem to go, as behind a proxy. */
  url?: string;
};

/**
 * What a gateway answers over HTTP, whatever runs it. A page of another site gets nothing: who asks shows a token in a
 * header, which only a page of the gateway itself can put there.
 */
export class Gateway {
  constructor(private readonly options: GatewayOptions) {}

  /** `path`: under the address of the gateway. `ip`: who asks. */
  async answer(request: Request, path: string, ip: string): Promise<Response> {
    let answer: Response;
    let email: string | undefined;
    try {
      if (/^(cross|same)-site$/.test(request.headers.get("sec-fetch-site") ?? ""))
        throw new Refusal(403, "Not from there");
      if (Number(request.headers.get("content-length") ?? 0) > MOST_LETTERS) throw new Refusal(413, "This is too long");
      email = await emailIn(request, path);
      answer = isAsked(path)
        ? await this.options.accounts.answer(request, path, ip)
        : Response.json((await this.#devices(request, path, ip)) ?? null);
    } catch (error) {
      const known = error instanceof Refusal;
      if (!known) console.error(error);
      const { status, message, code } = known ? error : new Refusal(500, "The gateway has a problem. Try again later");
      answer = Response.json({ error: message, ...(code && { code }) }, { status });
    }
    // Nobody waits longer, or gets another answer, because it could not be written down.
    await record(request, { path, ip, email, answer }).catch((error: unknown) => console.error(error));
    const headers = new Headers(answer.headers);
    for (const [name, value] of Object.entries(HEADERS)) headers.set(name, value);
    // It takes no part in this: a page has its token from the header.
    headers.delete("set-cookie");
    return new Response(answer.body, { status: answer.status, headers });
  }

  /** Whether the device that opens this socket may ask of the relay what it does. */
  async admits(request: Request): Promise<RelayAsk | null> {
    const { account = "", from = "", to, answer, at, proof = "" } = Object.fromEntries(askedOf(request));
    const ask = { account, from, ...(to && { to }), ...(answer && { answer }) };
    if (this.#isFromHere(request) && (await this.options.devices.admits(ask, Number(at), proof))) return ask;
    console.log(JSON.stringify({ event: RELAY, status: RelayEnd.signedOut, account: account.slice(0, 80) }));
    return null;
  }

  /** A browser says truthfully which page asks. A program says nothing. */
  #isFromHere(request: Request): boolean {
    const origin = request.headers.get("origin");
    if (origin === null) return true;
    if (!URL.canParse(origin)) return false;
    const { host } = new URL(origin);
    const { url = request.url } = this.options;
    return [new URL(request.url).host, new URL(url).host, request.headers.get("host")].includes(host);
  }

  async #devices(request: Request, path: string, ip: string): Promise<unknown> {
    if (BEFORE.includes(path))
      throw new Refusal(
        410,
        "This Veynode is too old to remove a device. Update it, or in a browser close it and open it again",
      );
    if (request.method !== "POST" || !Object.hasOwn(deviceRequests, path))
      throw new Refusal(404, "There is nothing here");
    const text = await request.text();
    if (text.length > MOST_LETTERS) throw new Refusal(413, "This is too long");
    const read = <T>(schema: z.ZodType<T>): T => {
      try {
        return schema.parse(JSON.parse(text));
      } catch {
        throw new Refusal(400, "This cannot be read");
      }
    };
    const { accounts, devices, relay } = this.options;
    const what = path as keyof typeof deviceRequests;
    if (what === "/api/passkeys/open") return await devices.openPasskey(read(deviceRequests[what]));
    if (what === "/api/login/take") return await devices.takeLogin(read(deviceRequests[what]));
    if (what === "/api/login/asked") return await devices.askedLogin(read(deviceRequests[what]));
    if (what === "/api/login/ask") {
      await devices.askLogin(read(deviceRequests[what]), ip);
      return null;
    }
    const told = (account: string) =>
      relay(account)
        .changed()
        .catch((error: unknown) => console.error(error));
    if (what === "/api/controlled") {
      const { account, isNews } = await devices.registerControlled(read(deviceRequests[what]));
      if (isNews) await told(account);
      return { ...(await devices.list(account, [])), passkeys: [] };
    }
    if (what === "/api/controlled/leave") {
      const asked = read(deviceRequests[what]);
      await devices.leaveControlled(asked);
      await told(asked.account);
      return null;
    }
    const member = await this.#member(request, ip);
    const { changed, online } = {
      // The others hear of it when they ask next, if not now.
      changed: () => told(member.account),
      online: () =>
        relay(member.account)
          .online()
          .catch((error: unknown): string[] => {
            console.error(error);
            return [];
          }),
    };
    switch (what) {
      case "/api/devices":
        if (await devices.register(member, read(deviceRequests[what]), () => accounts.sessions(request, ip)))
          await changed();
        break;
      case "/api/devices/leave":
        await devices.leave(member, read(deviceRequests[what]));
        await changed();
        return null;
      case "/api/devices/end":
        await devices.remove(member, read(deviceRequests[what]), (sessions) =>
          accounts.end(request, member.account, sessions, ip),
        );
        // Not `changed`: whoever removes a device has to know that it may still be connected.
        await relay(member.account).changed();
        break;
      case "/api/login/hand":
        await devices.handLogin(read(deviceRequests[what]));
        return null;
      case "/api/passkeys/add":
        await devices.addPasskey(member, read(deviceRequests[what]));
        break;
      case "/api/passkeys/remove":
        await devices.removePasskey(member, read(deviceRequests[what]));
        break;
      case "/api/passkeys/sign-in":
        await devices.setSignIn(member, read(deviceRequests[what]));
    }
    return await devices.list(member.account, await online());
  }

  async #member(request: Request, ip: string): Promise<Member> {
    const { accounts } = this.options;
    const session = await accounts.session(request, ip);
    if (!session) throw new Refusal(401, "You are signed out");
    const root = await accounts.root(request, session.account, ip);
    if (root === null) throw new Refusal(409, "The account has no key yet");
    return { account: session.account, session: session.id, root };
  }
}

const protocolsOf = (request: Request) => (request.headers.get("sec-websocket-protocol") ?? "").split(/\s*,\s*/);

function askedOf(request: Request): URLSearchParams {
  const [protocol, words = ""] = protocolsOf(request);
  if (protocol !== RELAY_PROTOCOL) return new URL(request.url).searchParams;
  try {
    return new URLSearchParams(new TextDecoder().decode(fromBase64Url(words)));
  } catch {
    // It asks nothing, and nobody may do that.
    return new URLSearchParams();
  }
}

/** For the answer to a socket, also to one that is refused: without it a browser takes none, and hears no code. */
export const relayHeaders = (request: Request): Headers =>
  new Headers(protocolsOf(request)[0] === RELAY_PROTOCOL ? { "sec-websocket-protocol": RELAY_PROTOCOL } : {});
