/** What is asked so often, or says so little, that only a refusal is written down. */
const QUIET = new Set([
  ...["/api/devices", "/api/keys/anchor", "/api/login/take", "/api/login/asked", "/api/passkeys/open"],
  ...["/api/auth/login-code/peek", "/api/auth/login-code/guest", "/api/controlled"],
]);

/** So that what belongs together is found, without the thing itself in the log. */
async function mark(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const field = (value: unknown, name: string): unknown => (value as Record<string, unknown> | null | undefined)?.[name];

/** Reads the email address out of what is asked. To be called before anybody else reads it. */
export async function emailIn(request: Request, path: string): Promise<string | undefined> {
  if (!/^\/api\/auth\/(sign-(in|up)\/email|request-password-reset)$/.test(path)) return undefined;
  const asked: unknown = await request
    .clone()
    .json()
    .catch(() => undefined);
  const email = field(asked, "email");
  return typeof email === "string" ? email.trim().toLowerCase() : undefined;
}

type Told = { path: string; ip: string; email: string | undefined; answer: Response };

/**
 * One line of JSON for each sign-in, each change to an account or its devices, and each request that was refused. The log
 * it goes to says when. No password, token, key or address of a mailbox is in it: see README.md.
 */
export async function record(request: Request, { path, ip, email, answer }: Told): Promise<void> {
  if (answer.ok && QUIET.has(path)) return;
  // Of these there is an answer to read, and it is short.
  const said: unknown =
    path.startsWith("/api/auth/") || !answer.ok
      ? await answer
          .clone()
          .json()
          .catch(() => undefined)
      : undefined;
  const token = answer.headers.get("set-auth-token") ?? request.headers.get("authorization")?.replace(/^Bearer /i, "");
  const account = field(field(said, "user"), "id");
  // Why it was refused. What is answered else may have a code too, one that signs in.
  const code = answer.ok ? undefined : field(said, "code");
  const line = {
    event: path.slice(0, 80),
    status: answer.status,
    ...(typeof code === "string" && { code: code.slice(0, 80) }),
    ip,
    ...(typeof account === "string" && { account }),
    ...(email !== undefined && { email: await mark(email) }),
    ...(token && { session: await mark(token) }),
  };
  console.log(JSON.stringify(line));
}
