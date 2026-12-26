import type { ContentBlock } from "@agentclientprotocol/sdk";

import type { PromptContent } from "./requests";

// Apart from `mentions.ts`: every page needs this for a chat's log, and only a chat the rest.

/**
 * Something that stands in a prompt after an @, so that a page can draw it when it is gone or called something else.
 * `name`: in small letters. `of`: the server's name, the tab's id, the app's, or the agent of the chat. `on`: the other
 * computer that has it, whatever that is called by now. `called`: what that one calls the app.
 */
export type Mention = {
  name: string;
  kind: "server" | "terminal" | "web" | "desktop" | "computer" | "app" | "chat";
  of?: string | undefined;
  on?: string | undefined;
  called?: string | undefined;
};

/** One on another computer. What is here is found by its name. */
export type FarMention = Mention & { kind: "server" | "app" | "computer"; on: string };

type Meta = { mentions?: Mention[] } | undefined;

/** What the node found in these words when they were sent. */
export const mentionsOf = (block: ContentBlock): Mention[] => (block._meta?.veynode as Meta)?.mentions ?? [];

export const farMentionsOf = (block: ContentBlock): FarMention[] =>
  mentionsOf(block).filter((one): one is FarMention => one.on !== undefined);

export const withMentions = (block: ContentBlock, mentions: Mention[]): ContentBlock => ({
  ...block,
  _meta: { ...block._meta, veynode: { ...(block._meta?.veynode as Meta), mentions } },
});

type SentText = Extract<PromptContent, { type: "text" }>;

/** Words of the person's as they are in the log, from how they were sent, */
export const blockOfText = ({ mentions, ...text }: SentText): ContentBlock =>
  mentions ? withMentions(text, mentions) : text;

/** and to be sent once more. */
export function sentText(block: Extract<ContentBlock, { type: "text" }>): SentText {
  const mentions = farMentionsOf(block);
  return { type: "text", text: block.text, ...(mentions.length > 0 && { mentions }) };
}
