import type { CallToolResult, Tool } from "@modelcontextprotocol/client";
import type { AppResult, AppView, Params } from "@veynode/protocol";

import type { OtherComputer } from "./other-computer";
import type { CallOptions, McpServer } from "./server";

/** What a session needs of an MCP server. `of`: the other computer it is on. */
export type AppServer = Pick<McpServer, "name" | "id" | "tools" | "call" | "view" | "read" | "hold"> & {
  readonly of?: string | undefined;
};

/** An App asks before each of its calls, and it is a long way. */
const KNOWN_MS = 10_000;

/**
 * An MCP server on another computer of the person's, for one session here. It runs there, and that computer says what it
 * may be used for (`servers-for-others.ts`). `by`: whether the agent here wants something of it or the person does. It is
 * settled here and never by what an agent says.
 */
export class ServerElsewhere implements AppServer {
  readonly name: string;
  readonly of: string;
  /** This and `instructions` are known once it was asked for its tools. */
  id: string | undefined;
  instructions: string | undefined;
  readonly #asked: Params<"server/tools">;
  readonly #others: () => OtherComputer[];
  #known: { tools: Promise<Tool[]>; until: number } | undefined;

  constructor(
    name: string,
    of: string,
    { sessionId, by, others }: { sessionId: string; by: "agent" | "person"; others: () => OtherComputer[] },
  ) {
    this.name = name;
    this.of = of;
    this.#asked = { name, sessionId, by };
    this.#others = others;
  }

  tools = (): Promise<Tool[]> => {
    if (this.#known && Date.now() < this.#known.until) return this.#known.tools;
    const known = { tools: this.#ask(), until: Date.now() + KNOWN_MS };
    this.#known = known;
    known.tools.catch(() => {
      if (this.#known === known) this.#known = undefined;
    });
    return known.tools;
  };

  call = async (tool: string, args: Record<string, unknown>, { signal }: CallOptions = {}): Promise<CallToolResult> =>
    (await this.#there().callServer({ ...this.#asked, id: this.id, tool, arguments: args }, signal)) as CallToolResult;

  view = async (uri: string): Promise<AppView> => await this.#there().askServer("server/view", { ...this.#asked, uri });

  read = async (uri: string): Promise<AppResult> =>
    await this.#there().askServer("server/read", { ...this.#asked, uri });

  /** Its own computer does, from the agent's first call on. */
  hold(): void {}

  letGo(): void {
    if (this.#asked.by === "agent") this.#computer()?.letGo(this.#asked.sessionId);
  }

  /** The agent's work is over for now: that computer may sleep again. */
  rest(): void {
    if (this.#asked.by === "agent") this.#computer()?.rest(this.#asked.sessionId);
  }

  async #ask(): Promise<Tool[]> {
    const { id, tools, instructions } = await this.#there().askServer("server/tools", this.#asked);
    this.id = id;
    this.instructions = instructions;
    return tools as Tool[];
  }

  #computer(): OtherComputer | undefined {
    return this.#others().find(({ id }) => id === this.of);
  }

  #there(): OtherComputer {
    const there = this.#computer();
    if (!there) throw new Error("That computer is not in your account any more");
    return there;
  }
}
