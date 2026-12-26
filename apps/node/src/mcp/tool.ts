import type { CallToolResult, Tool } from "@modelcontextprotocol/client";
import { z } from "zod";

/** One line of what can be seen: a line break would start a command, and what is invisible would hide in it. */
const isPlain = (text: string) => !/\p{C}|\p{Zl}|\p{Zp}/u.test(text);
/** Words of an agent's that the person reads. */
export const words = (most: number) => z.string().trim().min(1).max(most);
/** What the person has to see all of, such as a command. */
export const plainLine = (most: number) =>
  words(most).refine(isPlain, "One line, without characters that cannot be seen");

/** What a tool of Veynode's own says: a text, or parts of which some are pictures. */
type Said = string | CallToolResult["content"];

/** What is known of a call. `toolCallId`: what the agent calls it in the chat. `signal`: it has given it up. */
export type Calling = { toolCallId?: string | undefined; signal?: AbortSignal | undefined };

/** A tool of Veynode's own, and what it does. */
export type OwnTool = {
  tool: Tool;
  run: (args: Record<string, unknown>, calling?: Calling) => Promise<Said> | Said;
};

/** A limit that nobody meets by chance. */
const FAR = 1000;

/** Some agents read the whole list of tools with every prompt. Who goes past such a limit hears of it from the tool. */
function withoutFarLimits({ jsonSchema: schema }: { jsonSchema: z.core.JSONSchema.BaseSchema }): void {
  if (schema.minLength === 1) delete schema.minLength;
  for (const limit of ["maxLength", "maxItems", "maximum"] as const)
    if ((schema[limit] ?? 0) >= FAR) delete schema[limit];
}

export function define<Input extends z.ZodObject>({
  name,
  title,
  description,
  reads,
  destroys = false,
  input,
  run,
}: {
  name: string;
  title: string;
  description: string;
  /** It changes nothing. */
  reads: boolean;
  /** Something may be lost by it. */
  destroys?: boolean;
  input: Input;
  run: (args: z.output<Input>, calling: Calling) => Promise<Said> | Said;
}): OwnTool {
  // Which JSON Schema it is needs no word: MCP takes this one where none is said.
  const { $schema: _, ...inputSchema } = z.toJSONSchema(input, { io: "input", override: withoutFarLimits });
  const annotations = { readOnlyHint: reads, destructiveHint: destroys, openWorldHint: false };
  return {
    tool: { name, title, description, inputSchema: inputSchema as Tool["inputSchema"], annotations },
    run: (args, calling = {}) => run(input.parse(args), calling),
  };
}

/** Runs one of them. What goes wrong is for the agent to read. */
export async function runTool(
  tools: OwnTool[],
  name: string,
  args: Record<string, unknown>,
  calling?: Calling,
): Promise<CallToolResult> {
  try {
    const found = tools.find(({ tool }) => tool.name === name);
    if (!found) throw new Error(`There is no tool called ${name}`);
    const said = await found.run(args, calling);
    return { content: typeof said === "string" ? [{ type: "text", text: said }] : said };
  } catch (error) {
    const text = error instanceof z.ZodError ? z.prettifyError(error) : String((error as Error).message);
    return { content: [{ type: "text", text }], isError: true };
  }
}
