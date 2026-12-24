import { beforeEach, expect, test } from "bun:test";

import { accountsOf } from "./upstream";

const HERE = "https://veynode.com/next";
let asked: Request[];
let answers: () => Response;

const accounts = accountsOf({
  origin: "https://accounts.example.com",
  pages: "/next",
  ask: async (request) => {
    asked.push(request);
    return answers();
  },
});
const post = (body: object, headers = {}) => new Request(HERE, { method: "POST", headers, body: JSON.stringify(body) });

beforeEach(() => {
  asked = [];
  answers = () => Response.json({});
});

test("the accounts hear the token and who asks, and no cookie goes either way", async () => {
  const said = { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" };
  const headers = { "set-auth-token": "a token", "set-cookie": "session=theirs", "x-powered-by": "them" };
  answers = () => Response.json(said, { status: 403, headers });
  const sent = post({ email: "ada@example.com" }, { authorization: "Bearer mine", cookie: "session=mine" });
  const answer = await accounts.answer(sent, "/api/auth/sign-in/email", "10.0.0.1");

  expect(asked[0]!.url).toBe("https://accounts.example.com/api/auth/sign-in/email");
  expect(Object.fromEntries(asked[0]!.headers)).toMatchObject({
    origin: "https://accounts.example.com",
    authorization: "Bearer mine",
    "cf-connecting-ip": "10.0.0.1",
  });
  expect(asked[0]!.headers.has("cookie")).toBe(false);
  expect(answer.status).toBe(403);
  expect(await answer.json()).toEqual(said);
  expect(answer.headers.get("set-auth-token")).toBe("a token");
  expect(answer.headers.has("set-cookie")).toBe(false);
  expect(answer.headers.has("x-powered-by")).toBe(false);
});

test("a link in a mail leads to the web app of this gateway, whatever the client says", async () => {
  await accounts.answer(post({ email: "a", callbackURL: "/app" }), "/api/auth/sign-up/email", "");
  await accounts.answer(post({ email: "a" }), "/api/auth/request-password-reset", "");
  await accounts.answer(post({ password: "a" }), "/api/auth/delete-user", "");
  expect(await Promise.all(asked.map((request) => request.json()))).toEqual([
    { email: "a", callbackURL: "/next/verified" },
    { email: "a", redirectTo: "/next/reset" },
    { password: "a" },
  ]);
});

test("the keys have another path there, and nothing that is not listed is asked", async () => {
  await accounts.answer(new Request(HERE), "/api/keys/anchor", "");
  await accounts.answer(post({}), "/api/keys/wrapped-root/commit", "");
  expect(asked.map(({ method, url }) => `${method} ${new URL(url).pathname}`)).toEqual([
    "GET /mesh/v1/anchor",
    "POST /mesh/v1/wrapped-root/commit",
  ]);
  for (const path of ["/api/keys/nodes", "/api/keys/../../api/session", "/api/auth/get-session", "/api/profile/avatar"])
    await expect(accounts.answer(new Request(HERE), path, "")).rejects.toMatchObject({ status: 404 });
  expect(asked).toHaveLength(2);
});

test("a removed device's session is ended there, and no other; one it cannot find is refused", async () => {
  const there = (count: number) => Array.from({ length: count }, (_, nth) => ({ id: `s${nth}`, token: `t${nth}` }));
  answers = () => Response.json(asked.at(-1)!.method === "GET" ? there(3) : { status: true });
  const mine = post({ claims: {} }, { authorization: "Bearer mine" });
  await accounts.end(mine, "ada", { gone: ["s1", "ended already"], kept: ["s0"] }, "");
  expect(asked.map(({ method, url }) => `${method} ${new URL(url).pathname}`)).toEqual([
    "GET /api/auth/list-sessions",
    "POST /api/auth/revoke-session",
  ]);
  expect(await asked[1]!.json()).toEqual({ token: "t1" });
  expect(asked[1]!.headers.get("authorization")).toBe("Bearer mine");

  answers = () => Response.json(there(100));
  await expect(accounts.end(mine, "ada", { gone: ["the newest"], kept: [] }, "")).rejects.toMatchObject({
    status: 429,
  });
});

test("trouble there does not mean that somebody is signed out, or an account gone", async () => {
  const request = new Request(HERE);
  answers = () => Response.json(null);
  expect(await accounts.session(request, "")).toBeNull();
  answers = () => Response.json({ code: "not-found" }, { status: 404 });
  expect(await accounts.root(request, "ada", "")).toBeNull();
  answers = () => Response.json({ state: "deleted" });
  expect(await accounts.isGone("ada")).toBe(true);
  answers = () => Response.json({ state: "unknown" });
  expect(await accounts.isGone("ada")).toBe(false);

  answers = () => Response.json({ error: "Try again" }, { status: 503 });
  await expect(accounts.session(request, "")).rejects.toThrow("503");
  await expect(accounts.sessions(request, "")).rejects.toThrow("503");
  await expect(accounts.root(request, "ada", "")).rejects.toThrow("503");
  expect(await accounts.isGone("ada")).toBe(false);
});
