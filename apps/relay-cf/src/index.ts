import { accountRequests } from "@veynode/protocol";
import type { z } from "zod";

import { Accounts, type Caller } from "./accounts";
import { mailer } from "./mail";
import { Refusal } from "./refusal";

export type Env = {
  ACCOUNTS: D1Database;
  EMAIL?: SendEmail;
  ORIGIN: string;
  AUTH_SECRET?: string;
  MAIL_FROM?: string;
};

const MOST_BYTES = 4096;

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.protocol === "http:" && env.ORIGIN.startsWith("https:"))
      return Response.redirect(`${env.ORIGIN}${url.pathname}${url.search}`, 301);
    try {
      return Response.json((await answer(request, url.pathname, env)) ?? null, {
        headers: { "cache-control": "no-store" },
      });
    } catch (error) {
      const known = error instanceof Refusal;
      if (!known) console.error(error);
      return Response.json(
        { error: known ? error.message : "The account service has a problem. Try again later" },
        { status: known ? error.status : 500, headers: { "cache-control": "no-store" } },
      );
    }
  },
} satisfies ExportedHandler<Env>;

async function answer(request: Request, path: string, env: Env): Promise<unknown> {
  if (!env.AUTH_SECRET) throw new Error("AUTH_SECRET is not set");
  const accounts = new Accounts({
    db: env.ACCOUNTS,
    secret: env.AUTH_SECRET,
    origin: env.ORIGIN,
    mail: mailer(env),
  });
  const caller: Caller = {
    // Only in this header, which no page of another site can make a browser send.
    token: request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1],
    ip: request.headers.get("cf-connecting-ip") ?? "127.0.0.1",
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
