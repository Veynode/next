import { RELAY, RelayEnd, SHARED_SANDBOX, sharedSandboxResponse } from "@veynode/protocol";
import { Gateway, relayHeaders } from "@veynode/relay";

import { accountsIn, UNDER } from "./accounts";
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

/** So many accounts it looks at in a day. There, one address may ask for 30 in a minute. */
const MOST_LOOKED_AT = 20;

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const answer = await answerTo(request, env, ctx);
    // A socket has to be handed on as it is.
    if (answer.webSocket) return answer;
    const secure = new Response(answer.body, answer);
    secure.headers.set("strict-transport-security", "max-age=31536000");
    return secure;
  },

  /** One that was deleted in the Veynode before is not known to be gone here. For the others see `leaving` of the hub. */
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

async function answerTo(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  if (url.protocol === "http:" && env.ACCOUNTS_URL === undefined) {
    url.protocol = "https:";
    return Response.redirect(url.href, 301);
  }
  const path = url.pathname.startsWith(`${UNDER}/`) ? url.pathname.slice(UNDER.length) : url.pathname;
  if (path === SHARED_SANDBOX && request.method === "GET") return sharedSandboxResponse(url);
  if (path === RELAY && request.headers.get("upgrade") === "websocket") {
    const { webSocket } = await relay(request, env);
    return new Response(null, { status: 101, webSocket, headers: relayHeaders(request) });
  }
  const old = toOld(path);
  if (old) return old;
  const ip = request.headers.get("cf-connecting-ip") ?? "127.0.0.1";
  // Before it is asked: afterwards there may be no session any more to tell whose it was.
  const leaving = path === "/api/auth/delete-user" ? await accountOf(request, env, ip) : undefined;
  const answer = await gatewayOf(env).answer(request, path, ip);
  if (leaving !== undefined && answer.ok) ctx.waitUntil(env.HUB.getByName(leaving).leaving(leaving));
  return answer;
}

/** Whose session it is. Without an answer the account can be deleted all the same: `scheduled` finds it later. */
async function accountOf(request: Request, env: Env, ip: string): Promise<string | undefined> {
  try {
    return (await accountsIn(env).session(request, ip))?.account;
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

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
async function relay(request: Request, env: Env): Promise<Response> {
  try {
    const ask = await gatewayOf(env).admits(request);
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
