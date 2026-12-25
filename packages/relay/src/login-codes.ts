import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
  isAPIError,
  sessionMiddleware,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

const LASTS_MS = 10 * 60_000;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** How a session began: `code` for a computer's, nothing for one that somebody signed in to with the password. */
export const VIA = { via: { type: "string", required: false, input: false } } as const;
const isComputers = (session: object) => (session as { via?: unknown }).via === "code";

const REFUSED = { code: "INVALID_LOGIN_CODE", message: "This login code is not valid any more. Make a new one" };
const held = z.object({ userId: z.string(), sealed: z.string().optional() });

const readCode = (body: { code: string }): string => {
  const code = body.code.trim().replace(/^vn_/i, "").toUpperCase();
  if (!/^[A-Z2-7]{32}$/.test(code)) throw APIError.from("UNAUTHORIZED", REFUSED);
  return code;
};
/** The code itself is never kept. */
async function identifierOf(code: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return `login-code:${Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
/** In SQL, of a row of `verification`: whom its login code signs in. Null: it is none. */
export const LOGIN_CODE_OF = `CASE WHEN identifier LIKE 'login-code:%' THEN json_extract(value, '$.userId') END`;
const typed = z.object({ code: z.string().max(100) });

/**
 * A code that signs one more device in, once and within ten minutes. `sealed`: the account's root key, encrypted with what
 * the person carries over beside the code, or what that was made of: then the client makes the code too, and says it.
 */
export const loginCodes = () => {
  const make = async (userId: string, sealed?: string, made?: string) => {
    const code =
      made?.slice(3) ?? Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => LETTERS[byte & 31]).join("");
    const expiresAt = new Date(Date.now() + LASTS_MS);
    const row = { identifier: await identifierOf(code), value: JSON.stringify({ userId, sealed }), expiresAt };
    return { row, answer: { code: `vn_${code}`, expiresAt: expiresAt.getTime() } };
  };
  const use = [sessionMiddleware];
  return {
    id: "login-code",
    endpoints: {
      createLoginCode: createAuthEndpoint(
        "/login-code",
        {
          ...{ method: "POST", use },
          body: z.object({
            sealed: z.string().regex(/^[\w-]{16,2048}$/),
            code: z
              .string()
              .regex(/^vn_[A-Z2-7]{32}$/)
              .optional(),
          }),
        },
        async (ctx) => {
          const { row, answer } = await make(ctx.context.session.user.id, ctx.body.sealed, ctx.body.code);
          await ctx.context.internalAdapter.createVerificationValue(row);
          return ctx.json(answer);
        },
      ),
      /** For a computer that signed in with the password: its session is then no browser's. */
      createGuestLoginCode: createAuthEndpoint("/login-code/guest", { method: "POST", use }, async (ctx) => {
        const { row, answer } = await make(ctx.context.session.user.id);
        await ctx.context.internalAdapter.createVerificationValue(row);
        return ctx.json(answer);
      }),
      peekLoginCode: createAuthEndpoint("/login-code/peek", { method: "POST", body: typed }, async (ctx) => {
        const store = ctx.context.internalAdapter;
        const found = await store.findVerificationValue(await identifierOf(readCode(ctx.body)));
        if (!found || found.expiresAt.getTime() <= Date.now()) throw APIError.from("UNAUTHORIZED", REFUSED);
        const { userId, sealed } = held.parse(JSON.parse(found.value));
        const user = await store.findUserById(userId);
        if (!user) throw APIError.from("UNAUTHORIZED", REFUSED);
        return ctx.json({ accountId: user.id, email: user.email, sealed });
      }),
      redeemLoginCode: createAuthEndpoint("/login-code/redeem", { method: "POST", body: typed }, async (ctx) => {
        const store = ctx.context.internalAdapter;
        const found = await store.consumeVerificationValue(await identifierOf(readCode(ctx.body)));
        const user = found && (await store.findUserById(held.parse(JSON.parse(found.value)).userId));
        const session = user && (await store.createSession(user.id, false, { via: "code" }));
        if (!session) throw APIError.from("UNAUTHORIZED", REFUSED);
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ user: { id: user.id, email: user.email } });
      }),
    },
    rateLimit: [{ pathMatcher: (path: string) => path.startsWith("/login-code"), window: 60, max: 10 }],
  } satisfies BetterAuthPlugin;
};

/** Of a request, as better-auth copies its body. */
const ENDS = "endsBrowsers";
/** Whoever changes the password can sign the other browsers out with it. The computers stay. */
export const endsBrowsers = () => {
  const matcher = (ctx: { path?: string }) => ctx.path === "/change-password";
  return {
    id: "ends-browsers",
    hooks: {
      before: [
        {
          matcher,
          handler: createAuthMiddleware(async (ctx) => {
            const body = ctx.body as { revokeOtherSessions?: boolean };
            if (!body.revokeOtherSessions) return;
            return { context: { body: { ...body, revokeOtherSessions: false }, [ENDS]: true } };
          }),
        },
      ],
      after: [
        {
          matcher,
          handler: createAuthMiddleware(async (ctx) => {
            if (!(ctx as { [ENDS]?: true })[ENDS] || isAPIError(ctx.context.returned)) return;
            const current = await getSessionFromCtx(ctx);
            if (!current) return;
            const store = ctx.context.internalAdapter;
            const others = (await store.listSessions(current.user.id)).filter(
              (session) => session.token !== current.session.token && !isComputers(session),
            );
            if (others.length > 0) await store.deleteSessions(others.map(({ token }) => token));
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
};
