import type {
  AuthProvider,
  OAuthClientProvider,
  OAuthServerInfo,
  StoredOAuthClientInformation,
  StoredOAuthTokens,
} from "@modelcontextprotocol/client";

/** What is kept of a sign-in. It is as secret as a password. */
export type KeptSignIn = {
  /** Who Veynode is to that service. */
  client?: StoredOAuthClientInformation | undefined;
  /** The person made that there themselves: another one cannot be had. */
  given?: boolean | undefined;
  tokens?: StoredOAuthTokens | undefined;
  /** When the access token ends. */
  until?: number | undefined;
};

type Around = {
  back: () => string;
  kept: () => KeptSignIn;
  keep: (kept: KeptSignIn) => void;
};

/** A sign-in the person has begun in their browser. */
type Begun = { state: string; verifier: string; info: OAuthServerInfo; at: number };

/** To sign in at the service, which may ask for a password and a code from a phone. */
export const BEGUN_MS = 15 * 60_000;
const ANSWER_MS = 20_000;
const NOT_SIGNED_IN = "Not signed in";
/** An access token that ends this soon is renewed before it is used. */
const EARLY_MS = 60_000;

/**
 * The person's sign-in to an MCP server with an address (OAuth, as the MCP spec has it). The server says that it wants
 * one by refusing: then `isNeeded`. `begin` has the page for the person's browser, and `finish` takes what that brings
 * back. From then on it renews itself.
 */
export class SignIn implements AuthProvider {
  /** The server lets nobody in without one, and there is none that is good. */
  isNeeded = false;
  /** The service takes no app it does not know: the person has to make one there (`begin` with a client). */
  needsClient = false;
  /** Where the service sends the browser once the person has said yes: an address of this node's. */
  get back(): string {
    return this.#around.back();
  }
  readonly #url: string;
  readonly #around: Around;
  /** What the server said about where to sign in, when it refused. */
  #asked: { resourceMetadataUrl?: URL; scope?: string } = {};
  #begun: Begun | undefined;
  #renewing: Promise<void> | undefined;

  constructor(url: string, around: Around) {
    this.#url = url;
    this.#around = around;
  }

  /** For every request. */
  token = async (): Promise<string | undefined> => {
    const { tokens, until = Infinity } = this.#around.kept();
    if (tokens?.refresh_token && until < Date.now() + EARLY_MS) await this.#renew().catch(() => undefined);
    return this.#around.kept().tokens?.access_token;
  };

  /** The server refused. It is asked once more after this, unless this throws. */
  onUnauthorized = async ({ response }: { response: Response }): Promise<void> => {
    const { extractWWWAuthenticateParams } = await import("@modelcontextprotocol/client");
    this.#asked = extractWWWAuthenticateParams(response);
    try {
      await this.#renew();
    } catch (error) {
      this.isNeeded = true;
      throw error;
    }
  };

  /** Whether the person comes back from the sign-in that was begun here. */
  hasBegun = (state: string | null): boolean => this.#begun !== undefined && this.#begun.state === state;

  /** The page to sign in on, or null when the service wants to know who Veynode is first. */
  async begin(client?: { id: string; secret?: string | undefined }): Promise<string | null> {
    const { auth, discoverOAuthServerInfo, RegistrationRejectedError } = await import("@modelcontextprotocol/client");
    const info = await discoverOAuthServerInfo(this.#url, { ...this.#asked, fetchFn });
    const service = info.authorizationServerMetadata;
    if (client) {
      const secret = client.secret ? { client_secret: client.secret } : {};
      this.#around.keep({ client: { client_id: client.id, ...secret }, given: true });
    }
    // The service may have forgotten the one from before, or knows it with another address.
    else if (!this.#around.kept().given) this.#around.keep({});
    const begun: Begun = { state: crypto.randomUUID(), verifier: "", info, at: Date.now() };
    let page: URL | undefined;
    try {
      if (!this.#around.kept().client && service && !service.registration_endpoint) throw new UnknownHere();
      const provider = this.#provider(begun, (url) => (page = url));
      await auth(provider, { serverUrl: this.#url, ...this.#asked, fetchFn, forceReauthorization: true });
    } catch (error) {
      const isUnknown = error instanceof UnknownHere || error instanceof RegistrationRejectedError;
      if (!isUnknown) throw error;
      if (!service)
        throw new Error("This server has no sign-in. If you have a key for it, add it again with that in Headers", {
          cause: error,
        });
      this.needsClient = true;
      return null;
    }
    // It comes from the server, and is opened from Veynode's own page.
    if (!page || !/^https?:$/.test(page.protocol)) throw new Error("This server's sign-in has no page");
    this.#begun = begun;
    return page.href;
  }

  /** The person is back, with a code that is good for one use. */
  async finish(said: URLSearchParams): Promise<void> {
    const begun = this.#begun;
    this.#begun = undefined;
    if (!begun || begun.at + BEGUN_MS < Date.now()) throw new Error("It took too long");
    const authorizationCode = said.get("code");
    if (!authorizationCode) throw new Error("The service did not agree to it");
    const { auth } = await import("@modelcontextprotocol/client");
    const iss = said.get("iss") ?? undefined;
    await auth(this.#provider(begun), {
      serverUrl: this.#url,
      authorizationCode,
      fetchFn,
      ...this.#asked,
      ...(iss !== undefined && { iss }),
    });
    this.isNeeded = false;
    this.needsClient = false;
  }

  /** Once for all requests that were refused together: most services take a refresh token only once. */
  #renew(): Promise<void> {
    this.#renewing ??= this.#renewNow().finally(() => (this.#renewing = undefined));
    return this.#renewing;
  }

  async #renewNow(): Promise<void> {
    const { client, tokens } = this.#around.kept();
    if (!client || !tokens?.refresh_token) throw new Error(NOT_SIGNED_IN);
    const { auth } = await import("@modelcontextprotocol/client");
    await auth(this.#provider(), { serverUrl: this.#url, ...this.#asked, fetchFn });
  }

  /** Without `onPage` it only renews, or takes a code: it registers nothing, and sends nobody anywhere. */
  #provider(begun?: Begun, onPage?: (url: URL) => void): OAuthClientProvider {
    const { back, kept, keep } = this.#around;
    const methods = begun?.info.authorizationServerMetadata?.token_endpoint_auth_methods_supported;
    return {
      // What goes wrong is in the server's status, or on the page the person comes back to.
      sdkLogger: {},
      redirectUrl: back(),
      clientMetadata: {
        client_name: "Veynode",
        redirect_uris: [back()],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        // A program on the person's computer keeps no secret from them. Some services give every app one all the same.
        ...(methods?.includes("none") && { token_endpoint_auth_method: "none" }),
      },
      state: () => begun?.state ?? "",
      clientInformation: () => {
        const { client } = kept();
        if (!client && !onPage) throw new Error(NOT_SIGNED_IN);
        return client;
      },
      saveClientInformation: (client) => keep({ ...kept(), client }),
      tokens: () => kept().tokens,
      saveTokens: (tokens) => {
        const { expires_in: seconds } = tokens;
        keep({ ...kept(), tokens, until: seconds === undefined ? undefined : Date.now() + seconds * 1000 });
      },
      redirectToAuthorization: (url) => {
        if (!onPage) throw new Error(NOT_SIGNED_IN);
        onPage(url);
      },
      saveCodeVerifier: (verifier) => void (begun && (begun.verifier = verifier)),
      codeVerifier: () => begun?.verifier ?? "",
      discoveryState: () => begun?.info,
      invalidateCredentials: (what) => {
        if (what === "all" || what === "client") keep({});
        else if (what === "tokens") keep({ ...kept(), tokens: undefined, until: undefined });
      },
    };
  }
}

/** Nobody can register there by themselves. */
class UnknownHere extends Error {}

const fetchFn = (url: string | URL, init?: RequestInit): Promise<Response> =>
  fetch(url, {
    ...init,
    signal: AbortSignal.any([AbortSignal.timeout(ANSWER_MS), ...(init?.signal ? [init.signal] : [])]),
  });

/** What the browser shows when the person comes back. Nothing in it runs or loads. */
export function backPage(title: string, text: string, status = 200): Response {
  const safe = (words: string) => words.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);
  const style = `body{font:16px/1.5 system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;margin:0 24px;text-align:center}h1{font-size:20px;margin:0}p{margin:4px 0;opacity:.7}`;
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><title>${safe(title)}</title><style>${style}</style><h1>${safe(title)}</h1><p>${safe(text)}</p>`,
    {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        "referrer-policy": "no-referrer",
        "cache-control": "no-store",
      },
    },
  );
}
