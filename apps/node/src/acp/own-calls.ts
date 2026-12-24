import type { CallToolResult, Tool } from "@modelcontextprotocol/client";
import { type ContentBlock, stepPicture, type ToolCallContent, type ToolCallUpdate } from "@veynode/protocol";

import { VEYNODE } from "../mcp/servers";
import { SHOW_RESULT } from "../mcp/show-tool";
import type { OwnServer } from "../mcp/veynode";
import { parentOf } from "./outline";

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
  readonly #gave = new Map<string, { content: CallToolResult["content"]; show: boolean }>();
  /** The pictures and files that the agent shows the person, until they are in the chat. */
  #shown: ContentBlock[] = [];

  /** The server for a new process of the agent, which hears nothing of the calls before. */
  of(own: OwnServer): OwnServer {
    this.#tools = own.tools;
    this.#calls.clear();
    this.#gave.clear();
    this.#shown = [];
    return {
      ...own,
      call: async (name, args, toolCallId) => {
        const result = await own.call(name, args);
        if (name === SHOW_RESULT) {
          // The agent knows what it shows: a picture would only fill its context.
          const { content, ...rest } = result;
          for (const block of content)
            this.#shown.push(...(block.type === "resource_link" ? linkOf(block) : pictureOf(block)));
          return { ...rest, content: content.filter(({ type }) => type === "text") };
        }
        const show = args.show === true;
        if (toolCallId !== undefined) this.#gave.set(toolCallId, { content: result.content, show });
        // Over HTTP nothing says which of the agent's calls it is, nor whether that is a subagent's.
        else if (show) this.#shown.push(...result.content.flatMap(pictureOf));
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
    if (!gave) return mine;
    // What a subagent shows stays with its work.
    const isShown = (block: Block) => gave.show && block.type === "image" && parentOf(call) === undefined;
    this.#shown.push(...gave.content.filter(isShown).flatMap(pictureOf));
    const content = gave.content.filter((block) => !isShown(block)).flatMap(partOf);
    return { ...mine, content, rawOutput: undefined };
  }

  /** What the agent shows that stand in the chat by themselves, once. */
  takeShown(): ContentBlock[] {
    const shown = this.#shown;
    this.#shown = [];
    return shown;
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

type Block = CallToolResult["content"][number];

const pictureOf = (block: Block) =>
  block.type === "image" ? [{ type: "image" as const, data: block.data, mimeType: block.mimeType }] : [];

const linkOf = ({ uri, name, title, size }: Extract<Block, { type: "resource_link" }>) => [
  { type: "resource_link" as const, uri, name, ...(title && { title }), ...(size !== undefined && { size }) },
];

function partOf(block: Block): ToolCallContent[] {
  if (block.type === "image") return pictureOf(block).map(stepPicture);
  return block.type === "text" ? [{ type: "content", content: { type: "text", text: asItIs(block.text) } }] : [];
}

/** The chat takes a text for Markdown, which has no lines, and what is on a page may look like some. */
function asItIs(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map(({ length }) => length));
  const fence = "`".repeat(longest + 1);
  return `${fence}\n${text}\n${fence}`;
}
