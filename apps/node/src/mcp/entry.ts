import type { McpServer as AcpMcpServer } from "@agentclientprotocol/sdk";

import { answerOwn, type OwnServer } from "./veynode";

/** The revisions of MCP this speaks, the newest first. For what it does they do not differ. */
const REVISIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"];
const METHOD_NOT_FOUND = -32601;
const PARSE_ERROR = -32700;

type Message = { id?: string | number; method?: string; params?: Record<string, unknown> };

/**
 * Where an agent that has no MCP over ACP finds Veynode's own server: over HTTP, on the loopback address. Each session
 * has a key of its own, which only its agent gets to know, and which is good while that agent runs.
 */
export class McpEntry {
  static readonly PATH = "/mcp";
  readonly #servers = new Map<string, OwnServer>();
  /** Known once the node listens. */
  port = 0;

  /** What the agent gets, and what takes the key back. `known`: the key of an agent that another node has left. */
  open(own: OwnServer, known?: string): { key: string; declaration: AcpMcpServer; close: () => void } {
    const key = known ?? crypto.randomUUID() + crypto.randomUUID();
    this.#servers.set(key, own);
    return {
      key,
      declaration: {
        type: "http",
        name: own.name,
        url: `http://127.0.0.1:${this.port}${McpEntry.PATH}`,
        headers: [{ name: "Authorization", value: `Bearer ${key}` }],
      },
      close: () => void this.#servers.delete(key),
    };
  }

  async answer(request: Request): Promise<Response> {
    // A browser says where a page is from, and an agent is none.
    if (request.headers.has("origin")) return new Response("Forbidden", { status: 403 });
    const key = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
    const own = key === undefined ? undefined : this.#servers.get(key);
    if (!own) return new Response("Unauthorized", { status: 401 });
    // It has nothing to say by itself, and keeps no session.
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
    const say = (body: object, status = 200) => Response.json({ jsonrpc: "2.0", ...body }, { status });
    let message: Message;
    try {
      message = (await request.json()) as Message;
    } catch {
      return say({ id: null, error: { code: PARSE_ERROR, message: "Not JSON" } }, 400);
    }
    const { id, method = "", params = {} } = message;
    if (id === undefined) return new Response(null, { status: 202 });
    const wanted = params.protocolVersion;
    const revision = REVISIONS.find((one) => one === wanted) ?? REVISIONS[method === "initialize" ? 1 : 0]!;
    const result = await answerOwn(own, revision, method, params, { signal: request.signal });
    if (!result) return say({ id, error: { code: METHOD_NOT_FOUND, message: `Not supported: ${method}` } });
    return say({ id, result: { resultType: "complete", ...result } });
  }
}
