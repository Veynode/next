import type { ClientContext, McpServer as AcpMcpServer } from "@agentclientprotocol/sdk";
import {
  type McpOperationContext,
  type McpOverAcpProvider,
  McpProtocolError,
  type McpRequestHandler,
} from "@agentclientprotocol/sdk/unstable";
import type { CallToolResult, Client } from "@modelcontextprotocol/client";

import { wordsOf } from "./config";
import { isFor, type McpServer } from "./server";
import type { AppServer } from "./server-elsewhere";
import { answerOwn, FRESH, type OwnServer } from "./veynode";

/** Runs a tool for the agent, and shows its App if it brings one. */
export type RunTool = (
  server: AppServer,
  name: string,
  args: Record<string, unknown>,
  context: Partial<Pick<McpOperationContext, "signal" | "toolCallId" | "params" | "notify">>,
) => Promise<CallToolResult>;

const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
/** The only revision MCP over ACP speaks. */
const REVISION = "2026-07-28";

/**
 * The person's MCP servers as an agent gets them. Through the node, over the ACP connection: then the node sees
 * each call, and which tool call of the agent it belongs to. MCP over ACP is not stable yet, and is in this file only.
 * An agent without it gets the servers themselves; their tools work and their Apps do not show. `own` is nowhere but in
 * the node: such an agent gets it at `entry`, if it takes servers over HTTP. `known`: by what an agent that another node
 * has left knows them.
 */
export async function offer(
  servers: McpServer[],
  { agent, provider, overAcp }: { agent: ClientContext; provider: McpOverAcpProvider; overAcp: boolean },
  run: RunTool,
  own: OwnServer,
  entry: () => AcpMcpServer[],
  known: Record<string, string> = {},
): Promise<AcpMcpServer[]> {
  if (!overAcp) return [...(await Promise.all(servers.map(itself))), ...entry()];
  const register = (name: string, handler: McpRequestHandler) =>
    provider.registerServer(agent, { name, handler, ...(known[name] && { serverId: known[name] }) })
      .declaration as unknown as AcpMcpServer;
  return [...servers.map((server) => register(server.name, serve(server, run))), register(own.name, serveOwn(own))];
}

const listOf = (pairs: Record<string, string>) => Object.entries(pairs).map(([name, value]) => ({ name, value }));

async function itself({ name, config, signIn }: McpServer): Promise<AcpMcpServer> {
  if ("url" in config) {
    // It ends after an hour or so, and such an agent then has to start again. It cannot renew it.
    const token = await signIn?.token();
    const headers = { ...config.headers, ...(token !== undefined && { Authorization: `Bearer ${token}` }) };
    return { type: "http", name, url: config.url, headers: listOf(headers) };
  }
  const [command = "", ...args] = wordsOf(config.command);
  return { name, command, args, env: listOf(config.env) };
}

/** Passes an agent's requests on to the server. */
function serve(server: McpServer, run: RunTool): McpRequestHandler {
  return async (context) => {
    try {
      return {
        result: { resultType: "complete", ...(await server.use((client) => answer(client, server, run, context))) },
      };
    } catch (error) {
      const { ProtocolError } = await import("@modelcontextprotocol/client");
      if (error instanceof ProtocolError) throw new McpProtocolError(error.code, error.message, error.data);
      throw error;
    }
  };
}

/** Answers with what is in the node. */
function serveOwn(own: OwnServer): McpRequestHandler {
  return async ({ method, params = {}, toolCallId, signal }) => {
    const result = await answerOwn(own, REVISION, method, params, { toolCallId, signal });
    if (!result) throw new McpProtocolError(METHOD_NOT_FOUND, `Not supported: ${method}`);
    return { result: { resultType: "complete", ...result } };
  };
}

function textIn(params: Record<string, unknown>, name: string, method: string): string {
  const value = params[name];
  if (typeof value !== "string") throw new McpProtocolError(INVALID_PARAMS, `${method} needs ${name}`);
  return value;
}

const argumentsIn = ({ arguments: args }: Record<string, unknown>): Record<string, unknown> =>
  args !== null && typeof args === "object" ? { ...args } : {};

async function answer(client: Client, server: McpServer, run: RunTool, context: McpOperationContext): Promise<object> {
  const { method, params: { _meta: _, ...params } = {}, signal } = context;
  const text = (name: string) => textIn(params, name, method);
  switch (method) {
    case "server/discover": {
      const { tools, resources, prompts } = client.getServerCapabilities() ?? {};
      const instructions = client.getInstructions();
      return {
        supportedVersions: [REVISION],
        // What changes in its lists shows the next time the agent asks.
        capabilities: {
          ...(tools && { tools: {} }),
          ...(resources && { resources: {} }),
          ...(prompts && { prompts: {} }),
        },
        serverInfo: client.getServerVersion() ?? { name: server.name, version: "0" },
        ...(instructions && { instructions }),
        ...FRESH,
      };
    }
    case "tools/list":
      return { tools: (await server.tools()).filter((tool) => isFor("model", tool)), ...FRESH };
    case "tools/call":
      return run(server, text("name"), argumentsIn(params), context);
    case "resources/list":
      return { ...(await client.listResources(params, { signal })), ...FRESH };
    case "resources/templates/list":
      return { ...(await client.listResourceTemplates(params, { signal })), ...FRESH };
    case "resources/read":
      return { ...(await client.readResource({ uri: text("uri") }, { signal })), ...FRESH };
    case "prompts/list":
      return { ...(await client.listPrompts(params, { signal })), ...FRESH };
    case "prompts/get":
      return client.getPrompt({ ...params, name: text("name") }, { signal });
    default:
      throw new McpProtocolError(METHOD_NOT_FOUND, `Not supported: ${method}`);
  }
}
