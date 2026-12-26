const PATIENCE_MS = 20_000;

/** What went wrong by its code, for the person. The gateway's own words are for whoever has none of these. */
const WORDS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "The email or the password is not right",
  INVALID_PASSWORD: "The password is not right",
  USER_ALREADY_EXISTS: "This email has an account already. Sign in with it",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "This email has an account already. Sign in with it",
  MAIL_NOT_SENT: "The mail could not be sent. Try again later",
  INVALID_LOGIN_CODE: "This login code is not valid any more. Make a new one",
  RESET_EMAIL_MISMATCH: "This link is of another email",
  INVALID_TOKEN: "This link is not good any more. Ask for a new one",
  ROOT_PASSWORD_REFUSED: "The password was changed meanwhile. Try again",
  TOO_MANY_PASSWORDS: "Too many wrong passwords for this email. Try again in an hour, or set a new password",
  MAIL_ASKED_TOO_OFTEN: "Too many mails were asked for from your network today. Try again tomorrow",
  "fresh-required": "Sign in again, and then start over",
};
const BROKEN = "The gateway has a problem. Try again later";

/** The gateway said no. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined,
    /** This device does not belong to the account any more. */
    readonly isSignedOut: boolean,
  ) {
    super(message);
  }
}

/** `token`: of the session that began with this answer. */
export type Answer<T> = { said: T; token: string | undefined };

/** What one device asks of its gateway. */
export class Ask {
  constructor(
    readonly gateway: string,
    private readonly at: string,
    readonly token: string | undefined,
    private readonly signedOut: () => void,
  ) {}

  /** The same in another session. */
  with(token: string | undefined): Ask {
    return new Ask(this.gateway, this.at, token, () => {});
  }

  get<T>(path: string): Promise<Answer<T>> {
    return this.#ask<T>(path, { method: "GET" });
  }

  post<T = unknown>(path: string, body: object): Promise<Answer<T>> {
    return this.#ask<T>(path, { method: "POST", body: JSON.stringify(body) });
  }

  async #ask<T>(path: string, init: RequestInit): Promise<Answer<T>> {
    const { token } = this;
    let answer: Response;
    let said: unknown;
    try {
      answer = await fetch(this.at + path, {
        ...init,
        headers: {
          "content-type": "application/json",
          ...(token !== undefined && { authorization: `Bearer ${token}` }),
        },
        // At veynode.com the Veynode before has a cookie of the same accounts, and keeps it.
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(PATIENCE_MS),
      });
      said = await answer.json().catch(() => undefined);
    } catch (error) {
      throw new Error(`${this.gateway} cannot be reached. Try again later`, { cause: error });
    }
    if (answer.ok && said !== undefined)
      return { said: said as T, token: answer.headers.get("set-auth-token") ?? undefined };
    const { error, message, code } = (said ?? {}) as { error?: unknown; message?: string; code?: string };
    // Something on the way, such as a firewall, refuses with a page. Taken for the gateway it would cost the root key.
    const isSignedOut =
      token !== undefined &&
      said !== undefined &&
      ((answer.status === 401 && code !== "INVALID_LOGIN_CODE") || (answer.status === 403 && path === "/api/devices"));
    if (isSignedOut) this.signedOut();
    throw new Refused(
      wordsFor(answer.status, code, typeof error === "string" ? error : message),
      answer.status,
      code,
      isSignedOut,
    );
  }
}

function wordsFor(status: number, code: string | undefined, said: string | undefined): string {
  if (code !== undefined && Object.hasOwn(WORDS, code)) return WORDS[code]!;
  if (status === 401) return "You are signed out. Sign in again";
  if (status === 429) return said && !/^too many requests/i.test(said) ? said : "Too many tries. Wait a minute";
  return status >= 500 && status !== 503 ? BROKEN : (said ?? BROKEN);
}
