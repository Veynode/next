import type { ContentBlock } from "@agentclientprotocol/sdk";

// Apart from `mentions.ts`: every page needs this for a chat's log, and only a chat the rest.

/**
 * Something that stands in a prompt after an @, so that a page can draw it when it is gone or called something else.
 * `name`: in small letters. `of`: the server's name, the tab's id, the app's, or the agent of the chat. `on`: the other
 * computer that has the app or the server. Without `of` that one had yet to say what it is.
 */
export type Mention = {
  name: string;
  kind: "server" | "terminal" | "web" | "desktop" | "computer" | "app" | "chat";
  of?: string | undefined;
  on?: string | undefined;
};

type Meta = { mentions?: Mention[] } | undefined;

/** What the node found in these words when they were sent. */
export const mentionsOf = (block: ContentBlock): Mention[] => (block._meta?.veynode as Meta)?.mentions ?? [];

export const withMentions = (block: ContentBlock, mentions: Mention[]): ContentBlock => ({
  ...block,
  _meta: { ...block._meta, veynode: { ...(block._meta?.veynode as Meta), mentions } },
});
