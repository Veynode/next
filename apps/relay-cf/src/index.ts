import { accountRequests, RELAY, RelayEnd, sharedSandboxResponse, WEB_SERVICE } from "@veynode/protocol";
import type { z } from "zod";

import { Accounts, type Caller } from "./accounts";
import { type Hub, refuse } from "./hub";
import { mailer } from "./mail";
import { Refusal } from "./refusal";

export { Hub } from "./hub";

export type Env = {
  ACCOUNTS: D1Database;
  HUB: DurableObjectNamespace<Hub>;
  EMAIL?: SendEmail;
  ORIGIN: string;
  AUTH_SECRET?: string;
  MAIL_FROM?: string;
};

const MOST_BYTES = 4096;
/** Where it is for the web app, on the same host. */
const UNDER = "/next";
/** The page that Apps run in, for the web app: see `sandbox.ts` of the protocol. */
const SANDBOX = "/api/app";
/** Nothing else here is a page, whatever a browser takes it for. */
const HEADERS = {
  "cache-control": "no-store",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "x-content-type-options": "nosniff",
};

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.protocol === "http:" && env.ORIGIN.startsWith("https:")) {
      url.protocol = "https:";
      return Response.redirect(url.href, 301);
    }
    const under = url.pathname.startsWith(`${UNDER}/`) ? UNDER : "";
    const path = url.pathname.slice(under.length);
    const service = under ? WEB_SERVICE : env.ORIGIN;
    if (path === RELAY && request.headers.get("upgrade") === "websocket")
      return await relay(request, url, service, env);
    if (path === SANDBOX && request.method === "GET") return sharedSandboxResponse(url);
    try {
      return Response.json((await answer(request, path, accountsOf(env, service))) ?? null, { headers: HEADERS });
    } catch (error) {
      const known = error instanceof Refusal;
      if (!known) console.error(error);
      return Response.json(
        { error: known ? error.message : "The account service has a problem. Try again later" },
        { status: known ? error.status : 500, headers: HEADERS },
      );
    }
  },
} satisfies ExportedHandler<Env>;

function accountsOf(env: Env, service: string): Accounts {
  if (!env.AUTH_SECRET) throw new Error("AUTH_SECRET is not set");
  return new Accounts({
    db: env.ACCOUNTS,
    secret: env.AUTH_SECRET,
    origin: env.ORIGIN,
    service,
    hub: (account) => env.HUB.getByName(account),
    mail: mailer(env),
  });
}

const addressOf = (request: Request) => request.headers.get("cf-connecting-ip") ?? "127.0.0.1";

/** A socket to the relay of the account, for a device that signed what it asks. */
async function relay(request: Request, url: URL, service: string, env: Env): Promise<Response> {
  const { from = "", to, answer, at, proof = "" } = Object.fromEntries(url.searchParams);
  try {
    const ask = { from, ...(to && { to }), ...(answer && { answer }) };
    const account = await accountsOf(env, service).accountOf(ask, Number(at), proof, addressOf(request));
    const asked = new URLSearchParams({ account, ...ask });
    return await env.HUB.getByName(account).fetch(new Request(`https://hub/?${asked.toString()}`, request));
  } catch (error) {
    if (error instanceof Refusal && error.status === 401) return refuse(RelayEnd.signedOut);
    console.error(error);
    return refuse(RelayEnd.broken);
  }
}

async function answer(request: Request, path: string, accounts: Accounts): Promise<unknown> {
  // A page of another site could have codes mailed in the name of who looks at it. Only a browser says this.
  if (/^(cross|same)-site$/.test(request.headers.get("sec-fetch-site") ?? "")) throw new Refusal(403, "Not from there");
  const caller: Caller = {
    // Only in this header, which no page of another site can make a browser send.
    token: request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1],
    ip: addressOf(request),
  };
  if (path === "/api/account" && request.method === "GET") return await accounts.read(caller);
  if (request.method !== "POST" || !(path in accountRequests)) throw new Refusal(404, "There is nothing here");
  const body = async <T>(schema: z.ZodType<T>): Promise<T> => {
    const text = await request.text();
    if (text.length > MOST_BYTES) throw new Refusal(413, "This is too long");
    try {
      return schema.parse(JSON.parse(text));
    } catch {
      throw new Refusal(400, "This cannot be read");
    }
  };
  switch (path as keyof typeof accountRequests) {
    case "/api/code":
      return await accounts.sendCode(await body(accountRequests["/api/code"]), caller);
    case "/api/sign-in":
      return await accounts.signIn(await body(accountRequests["/api/sign-in"]), caller);
    case "/api/sign-out":
      return await accounts.signOut(caller);
    case "/api/device/remove":
      return await accounts.removeDevice(await body(accountRequests["/api/device/remove"]), caller);
    case "/api/account/delete":
      return await accounts.delete(await body(accountRequests["/api/account/delete"]), caller);
  }
}
