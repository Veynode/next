import type { CallToolResult, Tool } from "@modelcontextprotocol/client";
import { stepPicture, type ToolCallContent, type ToolCallUpdate } from "@veynode/protocol";

import { VEYNODE } from "../mcp/servers";
import type { OwnServer } from "../mcp/veynode";

/** As Claude Code and Codex call one, `veynode: read_page`, and as OpenCode does, `veynode_read_page`. */
const NAME = new RegExp(`^${VEYNODE}(?:: |_)(\\w+)$`);

/**
 * The agent's calls of Veynode's own tools, as the chat is to have them. An agent tells the name of the tool, and of a
 * picture only where it put it: here each call has the tool's title, and what the tool gave.
 */
export class OwnCalls {
  #tools: Tool[] = [];
  /** The calls that go on. */
  readonly #calls = new Map<string, { tool: Tool; about: string | undefined }>();
  /** What came of them, until the agent says so too. */
  readonly #gave = new Map<string, CallToolResult["content"]>();

  /** The server for a new process of the agent, which hears nothing of the calls before. */
  of(own: OwnServer): OwnServer {
    this.#tools = own.tools;
    this.#calls.clear();
    this.#gave.clear();
    return {
      ...own,
      call: async (name, args, toolCallId) => {
        const result = await own.call(name, args);
        if (toolCallId !== undefined) this.#gave.set(toolCallId, result.content);
        return result;
      },
    };
  }

  /** What the agent says of a call. That of another tool stays as it is. */
  told<T extends ToolCallUpdate>(call: T): T {
    const { toolCallId, title, kind, rawInput, status } = call;
    const named = this.#tools.find(({ name }) => name === NAME.exec(title ?? "")?.[1]);
    const known = this.#calls.get(toolCallId);
    const tool = named ?? known?.tool;
    if (!tool) return call;
    const said = aboutOf(rawInput);
    const about = said ?? known?.about;
    this.#calls.set(toolCallId, { tool, about });
    const mine: T = {
      ...call,
      ...((title || said) && { title: `${tool.title}${about ?? ""}` }),
      // To Codex each is a command.
      ...(kind && { kind: "other" }),
    };
    if (status !== "completed" && status !== "failed") return mine;
    const gave = this.#gave.get(toolCallId);
    this.#calls.delete(toolCallId);
    this.#gave.delete(toolCallId);
    // Codex has all of it in there, and the log would have each picture twice.
    return gave ? { ...mine, content: gave.flatMap(partOf), rawOutput: undefined } : mine;
  }
}

/** What the call is about, where it says that in a word: the place of a page, or an app, and on which other computer. */
function aboutOf(rawInput: unknown): string | undefined {
  const input = record(rawInput);
  // Codex has them in there.
  const { url, app, computer } = "arguments" in input ? record(input.arguments) : input;
  const what = typeof url === "string" && URL.canParse(url) ? new URL(url).host : app;
  const about = typeof what === "string" && what ? `: ${what}` : "";
  return `${about}${typeof computer === "string" && computer ? ` on ${computer}` : ""}` || undefined;
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};

function partOf(block: CallToolResult["content"][number]): ToolCallContent[] {
  if (block.type === "image") return [stepPicture({ type: "image", data: block.data, mimeType: block.mimeType })];
  return block.type === "text" ? [{ type: "content", content: { type: "text", text: asItIs(block.text) } }] : [];
}

/** The chat takes a text for Markdown, which has no lines, and what is on a page may look like some. */
function asItIs(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map(({ length }) => length));
  const fence = "`".repeat(longest + 1);
  return `${fence}\n${text}\n${fence}`;
}
