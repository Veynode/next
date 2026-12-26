import type { ToolCallUpdate } from "./acp";

/** What a question is about, where that is no App. The page has a picture for each. */
export type AskAbout = "terminal" | "page" | "tabs" | "task" | "later" | "chat" | "agent" | "settings";

/**
 * How a question about something of Veynode's own is drawn: as a card with the title of its step, and not as a tool that
 * wants to be allowed. The text of the step is what the person can unfold. A page that does not know it shows the
 * question as any other.
 */
export type AskCard = {
  /** `app`: an MCP server by its name. `logo`: its own, as a data URL, of one that is not here yet or will be gone. */
  about: AskAbout | { app: string; logo?: string | undefined };
  /** What to know before a yes, in one line. */
  line: string;
  /** What will run, or be asked. All of it is seen at once. */
  command?: string | undefined;
  /** The text is to be read before a yes, so it is unfolded. */
  open?: true | undefined;
  /** What is gone after a yes does not come back. */
  ends?: true | undefined;
};

type Meta = ToolCallUpdate["_meta"];

/** `server`: the MCP server it is about, where a page is to know that. */
export const withAskCard = (card: AskCard, server?: string) => ({
  _meta: { veynode: { ...(server !== undefined && { server }), card } },
});

/** Undefined for a call that is no such question. Only the node makes them. */
export const askCardOf = (meta: Meta): AskCard | undefined => (meta?.veynode as { card?: AskCard } | undefined)?.card;
