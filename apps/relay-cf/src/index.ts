import { RELAY, RelayEnd, sharedSandboxResponse } from "@veynode/protocol";
import { accountsOf, Gateway } from "@veynode/relay";

import { devicesIn } from "./devices";
import { type Hub, refuse } from "./hub";

export { Hub } from "./hub";

export type Env = {
  DEVICES: D1Database;
  HUB: DurableObjectNamespace<Hub>;
  /** The Worker of the Veynode before, which has the accounts. */
  ACCOUNTS: Fetcher;
  /** In development: where they are instead. */
  ACCOUNTS_URL?: string;
};

/** Where this and the web app are at veynode.com. */
const UNDER = "/next";
/** The page that Apps run in, for the web app: see `sandbox.ts` of the protocol. */
const SANDBOX = "/api/app";
/** So many accounts it looks at in a day. There, one address may ask for 30 in a minute. */
const MOST_LOOKED_AT = 20;

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.protocol === "http:" && env.ACCOUNTS_URL === undefined) {
      url.protocol = "https:";
      return Response.redirect(url.href, 301);
    }
    const path = url.pathname.startsWith(`${UNDER}/`) ? url.pathname.slice(UNDER.length) : url.pathname;
    if (path === SANDBOX && request.method === "GET") return sharedSandboxResponse(url);
    if (path === RELAY && request.headers.get("upgrade") === "websocket") return await relay(request, url, env);
    return (
      toOld(path) ??
      (await gatewayOf(env).answer(request, path, request.headers.get("cf-connecting-ip") ?? "127.0.0.1"))
    );
  },

  /** An account that is deleted where the accounts are is not known to be gone here. */
  async scheduled(_, env): Promise<void> {
    const devices = devicesIn(env.DEVICES);
    const accounts = accountsIn(env);
    for (const account of await devices.quiet(MOST_LOOKED_AT)) {
      if (!(await accounts.isGone(account))) continue;
      await devices.forget(account);
      await env.HUB.getByName(account).changed(account);
    }
  },
} satisfies ExportedHandler<Env>;

const accountsIn = ({ ACCOUNTS, ACCOUNTS_URL }: Env) =>
  accountsOf({
    origin: ACCOUNTS_URL ?? "https://veynode.com",
    pages: UNDER,
    ask: (request) => (ACCOUNTS_URL === undefined ? ACCOUNTS.fetch(request) : fetch(request)),
  });

const gatewayOf = (env: Env) =>
  new Gateway({
    accounts: accountsIn(env),
    devices: devicesIn(env.DEVICES),
    relay: (account) => {
      const hub = env.HUB.getByName(account);
      return { online: async () => await hub.online(), changed: async () => await hub.changed(account) };
    },
  });

/** A socket to the relay of the account, for a device that signed what it asks. */
async function relay(request: Request, { searchParams }: URL, env: Env): Promise<Response> {
  try {
    const ask = await gatewayOf(env).admits(searchParams);
    if (!ask) return refuse(RelayEnd.signedOut);
    const asked = new URLSearchParams(ask);
    return await env.HUB.getByName(ask.account).fetch(new Request(`https://hub/?${asked.toString()}`, request));
  } catch (error) {
    console.error(error);
    return refuse(RelayEnd.broken);
  }
}

const SIGNED_OUT = [401, "You are signed out"] as const;
const TOO_OLD = [
  410,
  "This Veynode is too old. In a browser close it, and open it again. On a computer end it with Ctrl+C, install it again " +
    "the way you did before (npm install -g @veynode/cli, or the script at veynode.com/next), and run vn",
] as const;
/** What programs and pages up to 0.2.0-beta.3 ask. Once they are signed out they ask no more. */
const OLD: Record<string, readonly [status: number, error: string]> = {
  "/api/code": TOO_OLD,
  "/api/sign-in": TOO_OLD,
  "/api/account": SIGNED_OUT,
  "/api/sign-out": SIGNED_OUT,
  "/api/device/remove": SIGNED_OUT,
  "/api/account/delete": SIGNED_OUT,
};

function toOld(path: string): Response | undefined {
  const answer = OLD[path];
  if (!answer) return undefined;
  const [status, error] = answer;
  return Response.json({ error }, { status, headers: { "cache-control": "no-store" } });
}
