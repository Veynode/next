import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getIP, isAPIError } from "better-auth/api";

/** Wrong passwords in a row for one account, from everywhere together. The Veynode before has the same. */
export const PASSWORD_TRIES = { window: 3600, max: 50 } as const;

const model = "rateLimit";
type Context = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];
type Counted = { count: number };

const field = (body: unknown, name: string): string | undefined => {
  const value = (body as Record<string, unknown> | null | undefined)?.[name];
  return typeof value === "string" ? value : undefined;
};

/** An address without an account is counted too: so nobody learns which ones have one. */
async function keyOf(email: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase()));
  return `password|${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

const forget = async ({ context }: Context, email: string) =>
  await context.adapter.deleteMany({ model, where: [{ field: "key", value: await keyOf(email) }] });

/** Counts before the password is looked at: many at the same moment cannot all get through. */
async function mayTry(ctx: Context, key: string): Promise<boolean> {
  const { adapter } = ctx.context;
  const byKey = { field: "key", value: key };
  const now = Date.now();
  const begin = now - PASSWORD_TRIES.window * 1000;
  const counted = await adapter.incrementOne<Counted>({
    model,
    where: [
      byKey,
      { field: "lastRequest", operator: "gt", value: begin },
      { field: "count", operator: "lt", value: PASSWORD_TRIES.max },
    ],
    increment: { count: 1 },
  });
  if (counted) return true;
  const again = await adapter.incrementOne<Counted>({
    model,
    where: [byKey, { field: "lastRequest", operator: "lte", value: begin }],
    increment: {},
    set: { count: 1, lastRequest: now },
  });
  if (again) return true;
  const find = async () => await adapter.findOne<Counted>({ model, where: [byKey] });
  if (await find()) return false;
  try {
    await adapter.create({ model, data: { key, count: 1, lastRequest: now } });
    return true;
  } catch (error) {
    // Another one was first.
    if (await find()) return await mayTry(ctx, key);
    throw error;
  }
}

/** From where the account is signed in: whoever guesses elsewhere locks nobody out at home. */
async function isFromHome(ctx: Context, email: string): Promise<boolean> {
  const ip = ctx.request && getIP(ctx.request, ctx.context.options);
  const { internalAdapter } = ctx.context;
  const found = ip ? await internalAdapter.findUserByEmail(email.trim().toLowerCase()) : null;
  if (!found) return false;
  return (await internalAdapter.listSessions(found.user.id)).some(({ ipAddress }) => ipAddress === ip);
}

/** better-auth counts the tries of each network address only, and whoever guesses may have many. */
export const passwordTries = () =>
  ({
    id: "password-tries",
    // Of no request. It deletes what is older than the longest window it knows, and that has to be this one.
    rateLimit: [{ pathMatcher: () => false, ...PASSWORD_TRIES }],
    hooks: {
      before: [
        {
          matcher: ({ path }) => path === "/sign-in/email",
          handler: createAuthMiddleware(async (ctx) => {
            const email = field(ctx.body, "email");
            if (email === undefined || (await mayTry(ctx, await keyOf(email))) || (await isFromHome(ctx, email)))
              return;
            throw APIError.from("TOO_MANY_REQUESTS", {
              code: "TOO_MANY_PASSWORDS",
              message: "Too many wrong passwords for this email. Try again in an hour, or set a new password",
            });
          }),
        },
        {
          // Only the person has the link.
          matcher: ({ path }) => path === "/reset-password",
          handler: createAuthMiddleware(async (ctx) => {
            const { internalAdapter } = ctx.context;
            const link = await internalAdapter.findVerificationValue(`reset-password:${field(ctx.body, "token")}`);
            if (!link || link.expiresAt < new Date()) return;
            const user = await internalAdapter.findUserById(link.value);
            if (user) await forget(ctx, user.email);
          }),
        },
      ],
      after: [
        {
          matcher: ({ path }) => path === "/sign-in/email",
          handler: createAuthMiddleware(async (ctx) => {
            const email = field(ctx.body, "email");
            if (email !== undefined && !isAPIError(ctx.context.returned)) await forget(ctx, email);
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
