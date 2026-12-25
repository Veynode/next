import type { AppResult, AppView, Params, ServerTools } from "@veynode/protocol";

import type { McpServer } from "./server";
import type { McpServers } from "./servers";

type Call = { stop: AbortController; server: McpServer; by: "agent" | "person" };
/**
 * What came by one connection: the calls that run, by their ids, what is held for the agent of each session, and the
 * sessions whose agents have used something since they began to work.
 */
type There = { calls: Map<string, Call>; held: Map<string, Set<McpServer>>; atWork: Set<string> };
type Asked = Pick<Params<"server/tools">, "name" | "by">;

/**
 * The MCP servers of this computer for the chats on the person's other ones. The person may do with them there what they
 * may on a page of this one. Their agents get only those that the person has opened to them here. `Line`: the connection
 * such a computer came by.
 */
export class ServersForOthers<Line> {
  readonly #servers: Pick<McpServers, "get">;
  /** Whether the agent of a session there works with something here now. */
  readonly #onWork: (sessionId: string, atWork: boolean) => void;
  readonly #lines = new Map<Line, There>();

  constructor(servers: Pick<McpServers, "get">, onWork: (sessionId: string, atWork: boolean) => void) {
    this.#servers = servers;
    this.#onWork = onWork;
  }

  get isAtWork(): boolean {
    return [...this.#lines.values()].some(({ calls, atWork }) => calls.size > 0 || atWork.size > 0);
  }

  async tools(asked: Asked): Promise<ServerTools> {
    const server = this.#server(asked);
    const tools = await (asked.by === "agent"
      ? server.tools()
      : server.toolsToOpen("Settings, MCP servers on that computer"));
    const instructions = await server.use(async (client) => client.getInstructions());
    return { id: server.id, tools, instructions };
  }

  async view({ uri, ...asked }: Asked & { uri: string }): Promise<AppView> {
    return await this.#server(asked).view(uri);
  }

  async read({ uri, ...asked }: Asked & { uri: string }): Promise<AppResult> {
    return await this.#server(asked).read(uri);
  }

  async call(line: Line, params: Params<"server/call">): Promise<AppResult> {
    const { sessionId, by, id, tool, arguments: args, call } = params;
    const server = this.#server(params);
    if (id !== undefined && server.id !== id)
      throw new Error(`${server.name} is another server now than the one this was meant for`);
    const there = this.#lines.get(line) ?? { calls: new Map(), held: new Map(), atWork: new Set() };
    this.#lines.set(line, there);
    if (by === "agent") {
      const held = there.held.get(sessionId) ?? new Set();
      there.held.set(sessionId, held.add(server));
      server.hold(held);
      there.atWork.add(sessionId);
      this.#onWork(sessionId, true);
    }
    const stop = new AbortController();
    there.calls.set(call, { stop, server, by });
    try {
      return await server.call(tool, args, { signal: stop.signal });
    } finally {
      there.calls.delete(call);
    }
  }

  /** Only one that came by the same connection. */
  cancel(line: Line, call: string): void {
    this.#lines.get(line)?.calls.get(call)?.stop.abort();
  }

  /** The work of that session's agent is over for now. */
  rest(line: Line, sessionId: string): void {
    this.#lines.get(line)?.atWork.delete(sessionId);
    // Its computer may have come by another connection since.
    if (![...this.#lines.values()].some(({ atWork }) => atWork.has(sessionId))) this.#onWork(sessionId, false);
  }

  /** The agent of that session has ended. */
  letGo(line: Line, sessionId: string): void {
    this.rest(line, sessionId);
    const { held } = this.#lines.get(line) ?? {};
    const servers = held?.get(sessionId);
    if (!servers) return;
    held?.delete(sessionId);
    for (const server of servers) server.letGo(servers);
  }

  /** The person has closed this server to agents there: what they have under way in it ends. */
  close(name: string): void {
    const server = this.#servers.get(name);
    for (const { calls, held } of this.#lines.values()) {
      for (const one of calls.values())
        if (one.server === server && one.by === "agent")
          one.stop.abort(new Error(`The person has closed ${name} to agents on other computers`));
      for (const servers of held.values()) if (servers.delete(server)) server.letGo(servers);
    }
  }

  /** That computer is gone, and nobody waits for anything any more. */
  left(line: Line): void {
    const there = this.#lines.get(line);
    if (!there) return;
    for (const { stop } of there.calls.values()) stop.abort();
    for (const sessionId of new Set([...there.held.keys(), ...there.atWork])) this.letGo(line, sessionId);
    this.#lines.delete(line);
  }

  #server({ name, by }: Asked): McpServer {
    const server = this.#servers.get(name);
    if (by === "person") return server;
    const { shared, switchedOff, status } = server.info;
    const where = "in Veynode's Settings, MCP servers, on that computer";
    if (!shared)
      throw new Error(
        `The person has not let agents on other computers use ${name}. They can ${where}: the menu beside it has "Open to agents on other computers"`,
      );
    if (switchedOff) throw new Error(`${name} is switched off. The person can switch it on ${where}`);
    if (status === "sign_in") throw new Error(`${name} needs the person to sign in, ${where}`);
    return server;
  }
}
