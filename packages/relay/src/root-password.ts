import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, sensitiveSessionMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";

const body = z.object({
  newPassword: z.string().regex(/^[\w-]{43}$/),
  wrappedRoot: z.string().regex(/^[\w-]{16,4096}$/),
  signature: z.string().max(200),
});
export type RootPassword = z.infer<typeof body>;

/**
 * A new password without the one before, for a computer that is signed in: it has the root key, which signs it. All
 * sessions end, and this answer begins another one. The accounts of veynode.com have the same.
 *
 * `keep`: puts the root key's copy for this password beside the one that is there, or throws if the key did not sign.
 */
export const rootPassword = (
  keep: (account: string, asked: RootPassword) => Promise<void>,
  onChanged: (account: string) => Promise<void>,
) =>
  ({
    id: "root-password",
    endpoints: {
      rootPassword: createAuthEndpoint(
        "/root-password",
        { method: "POST", use: [sensitiveSessionMiddleware], body },
        async (ctx) => {
          const { user } = ctx.context.session;
          await keep(user.id, ctx.body).catch(() => {
            throw APIError.from("FORBIDDEN", {
              code: "ROOT_PASSWORD_REFUSED",
              message: "The account's key did not sign this password",
            });
          });
          const store = ctx.context.internalAdapter;
          await store.updatePassword(user.id, await ctx.context.password.hash(ctx.body.newPassword));
          await store.deleteUserSessions(user.id);
          await onChanged(user.id);
          const session = await store.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ status: true });
        },
      ),
    },
    rateLimit: [{ pathMatcher: (path: string) => path === "/root-password", window: 60, max: 5 }],
  }) satisfies BetterAuthPlugin;
