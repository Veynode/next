/** An MCP server that wants a sign-in, and the service that gives it, as most are: one that knows no newer revision. */
export function service({ registers = true, authorize = "/authorize" } = {}) {
  const seen = { registered: 0, renewed: 0, clients: [] as (string | null)[] };
  /** The one access token that is good, and the one refresh token. */
  let good = "";
  let refresh = "";
  let challenge = "";
  const give = () => {
    good = crypto.randomUUID();
    refresh = crypto.randomUUID();
    return Response.json({ access_token: good, refresh_token: refresh, token_type: "Bearer", expires_in: 3600 });
  };
  const at = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { origin, pathname, searchParams } = new URL(request.url);
      if (pathname === "/.well-known/oauth-protected-resource/mcp")
        return Response.json({ resource: `${origin}/mcp`, authorization_servers: [origin] });
      if (pathname === "/.well-known/oauth-authorization-server")
        return Response.json({
          issuer: origin,
          authorization_endpoint: new URL(authorize, origin).href,
          token_endpoint: `${origin}/token`,
          response_types_supported: ["code"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
          ...(registers && { registration_endpoint: `${origin}/register` }),
        });
      if (pathname === "/register") {
        seen.registered++;
        return Response.json({ ...((await request.json()) as object), client_id: `client-${seen.registered}` });
      }
      if (pathname === "/authorize") {
        seen.clients.push(searchParams.get("client_id"));
        challenge = searchParams.get("code_challenge") ?? "";
        const back = new URL(searchParams.get("redirect_uri")!);
        back.searchParams.set("code", "the-code");
        back.searchParams.set("state", searchParams.get("state")!);
        return Response.redirect(back.href);
      }
      if (pathname === "/token") {
        const form = new URLSearchParams(await request.text());
        if (form.get("grant_type") === "refresh_token") {
          if (form.get("refresh_token") !== refresh) return Response.json({ error: "invalid_grant" }, { status: 400 });
          seen.renewed++;
          return give();
        }
        const verifier = new Bun.CryptoHasher("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
        if (form.get("code") !== "the-code" || verifier !== challenge)
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        return give();
      }
      if (pathname !== "/mcp") return new Response(null, { status: 404 });
      if (!good || request.headers.get("authorization") !== `Bearer ${good}`)
        return new Response(null, { status: 401, headers: { "www-authenticate": `Bearer error="invalid_token"` } });
      if (request.method !== "POST") return new Response(null, { status: 405 });
      const { id, method, params } = (await request.json()) as { id?: number; method: string; params: object };
      if (id === undefined) return new Response(null, { status: 202 });
      const said: Record<string, object> = {
        initialize: { ...params, capabilities: { tools: {} }, serverInfo: { name: "notes", version: "1" } },
        "tools/list": { tools: [{ name: "find", inputSchema: { type: "object" } }] },
        "tools/call": { content: [{ type: "text", text: "found" }] },
      };
      const result = said[method];
      return Response.json({ jsonrpc: "2.0", id, ...(result ? { result } : { error: { code: -32601, message: "" } }) });
    },
  });
  return {
    at,
    seen,
    url: `http://127.0.0.1:${at.port}/mcp`,
    endToken: () => (good = "ended"),
    forget: () => (refresh = ""),
  };
}
