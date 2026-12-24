import { type Accounts, isAsked } from "./accounts";
import { Refusal } from "./refusal";

/** What of a request the other gateway has to see, and what of its answer who asked. No cookie either way. */
const THERE = ["authorization", "content-type", "accept-language", "user-agent"];
const BACK = ["content-type", "set-auth-token", "x-retry-after"];

/** Where the links in its mails lead: to a page of the web app here. */
const LINKS: Record<string, [name: string, page: string]> = {
  "/api/auth/sign-up/email": ["callbackURL", "/verified"],
  "/api/auth/sign-in/email": ["callbackURL", "/verified"],
  "/api/auth/request-password-reset": ["redirectTo", "/reset"],
};

/** It lists no more of an account there, and leaves out the newest. */
const MOST_SESSIONS = 100;

type Upstream = {
  origin: string;
  /** The path there under which the web app of this gateway is. */
  pages: string;
  ask: (request: Request) => Promise<Response>;
};

/**
 * The accounts of the Veynode before, which stay where they are: a person signs in here with what they have there. It is
 * asked as any client asks it.
 */
export function accountsOf({ origin, pages, ask }: Upstream): Accounts {
  const send = async (request: Request, path: string, ip: string, method = request.method): Promise<Response> => {
    const headers = new Headers({ origin, ...(ip && { "cf-connecting-ip": ip }) });
    for (const name of THERE) {
      const value = request.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    const body = method === "POST" ? { body: withLink(await request.text(), path) } : {};
    return await ask(new Request(origin + path, { method, headers, redirect: "manual", ...body }));
  };
  const withLink = (text: string, path: string): string => {
    const [name, page] = LINKS[path] ?? [];
    if (name === undefined) return text;
    try {
      return JSON.stringify({ ...(JSON.parse(text) as object), [name]: pages + page });
    } catch {
      throw new Refusal(400, "This cannot be read");
    }
  };
  const pathThere = (path: string) => path.replace(/^\/api\/keys\//, "/mesh/v1/");
  const read = async <T>(answer: Response): Promise<T> => {
    if (answer.status === 429) throw new Refusal(429, "Too many tries. Wait a minute");
    if (!answer.ok) throw new Error(`The accounts answer ${answer.status}`);
    return (await answer.json()) as T;
  };
  const list = async (request: Request, ip: string) =>
    await read<{ id: string; token: string }[]>(await send(request, "/api/auth/list-sessions", ip, "GET"));
  return {
    answer: async (request, path, ip) => {
      if (!isAsked(path)) throw new Refusal(404, "There is nothing here");
      const answer = await send(request, pathThere(path), ip);
      const headers = new Headers();
      for (const name of BACK) {
        const value = answer.headers.get(name);
        if (value !== null) headers.set(name, value);
      }
      return new Response(answer.body, { status: answer.status, headers });
    },
    session: async (request, ip) => {
      const answer = await send(request, "/api/auth/get-session", ip, "GET");
      const found = await read<{ session: { id: string }; user: { id: string } } | null>(answer);
      return found && { account: found.user.id, id: found.session.id };
    },
    sessions: async (request, ip) => {
      const found = await list(request, ip);
      return found.length < MOST_SESSIONS ? found.map(({ id }) => id) : null;
    },
    // Not what no device here is listed with: that may be the Veynode before.
    end: async ({ headers }, _, { gone }, ip) => {
      const found = await list(new Request(origin, { headers }), ip);
      if (found.length >= MOST_SESSIONS && gone.some((id) => !found.some((one) => one.id === id)))
        throw new Refusal(
          429,
          "You are signed in too often to find this device. Change your password, and sign out the others",
        );
      for (const { id, token } of found) {
        if (!gone.includes(id)) continue;
        const asked = new Request(origin, { method: "POST", headers, body: JSON.stringify({ token }) });
        await read(await send(asked, "/api/auth/revoke-session", ip));
      }
    },
    root: async (request, _, ip) => {
      const answer = await send(request, "/mesh/v1/anchor", ip, "GET");
      return answer.status === 404 ? null : (await read<{ rootPublicKey: string }>(answer)).rootPublicKey;
    },
    isGone: async (account) => {
      const path = `/mesh/v1/account-state/${encodeURIComponent(account)}`;
      const answer = await send(new Request(origin), path, "", "GET");
      return answer.ok && ((await answer.json()) as { state: string }).state === "deleted";
    },
  };
}
