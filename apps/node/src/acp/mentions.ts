import {
  appMentionOf,
  type BenchTab,
  chatMentionOf,
  computerMentionOf,
  type ContentBlock,
  DESKTOP_MENTION,
  type DesktopApp,
  type Mention,
  mentionOf,
  mentionPattern,
  readLetter,
  readSelection,
  type Session,
  withMentions,
} from "@veynode/protocol";

export type Mentionable = {
  /** The MCP servers the agent has, by name. */
  servers: string[];
  tabs: BenchTab[];
  /** It has the tools for the apps of this computer. */
  desktop: boolean;
  /** The apps of this computer, if it has these tools. */
  apps: DesktopApp[];
  /** The other computers whose apps it can ask for. `name`: what the tools take, `said`: what the person calls it. */
  computers: { name: string; said: string }[];
  /** The other chats. */
  chats: Session[];
};
export type Mentioned = {
  /** What to tell the agent, if anything. */
  blocks: ContentBlock[];
  /** The chats among them, by id. */
  chats: string[];
  /** For the pages, one for each name. */
  mentions: Mention[];
};

type Text = Extract<ContentBlock, { type: "text" }>;

/** A text that Veynode writes as the person, with words in it that the agent chose. */
export const withAgentsWords = (text: string): Text => ({ type: "text", text, _meta: { veynode: { agents: true } } });

export const isAgentsWords = ({ _meta }: ContentBlock): boolean =>
  (_meta?.veynode as { agents?: true } | undefined)?.agents === true;

/** What a command of the person's printed. */
export const isOfShell = (block: ContentBlock): boolean =>
  block.type === "text" && block.text.startsWith("<bash-input>");

/** What a page, a file, a command or the agent itself says is not the person's word: it names nothing. */
const isTheirs = (block: Text) =>
  !isAgentsWords(block) &&
  !isOfShell(block) &&
  readSelection(block.text) === undefined &&
  readLetter(block.text) === undefined;

const NOTHING: Mentioned = { blocks: [], chats: [], mentions: [] };

/**
 * What the names after an @ in a prompt are, for the agent: the words only have the name. Files are not among them: their
 * path says it.
 */
export function mentionedIn(
  content: ContentBlock[],
  { servers, tabs, desktop, apps, computers, chats }: Mentionable,
): Mentioned {
  // By the name in small letters. Two tabs may have the same one.
  const known = new Map<string, { is: string; mention: Mention; chat?: string | undefined }[]>();
  const add = (name: string, kind: Mention["kind"], is: string, of?: string, chat?: string) => {
    const key = name.toLowerCase();
    known.set(key, [...(known.get(key) ?? []), { is, mention: { name: key, kind, of }, chat }]);
  };
  for (const name of servers) add(name, "server", `the MCP server "${name}": use its tools`, name);
  for (const tab of tabs) {
    const name = mentionOf(tab);
    if (name === undefined) continue;
    if (tab.kind === "terminal")
      add(name, "terminal", `the terminal in the tab ${tab.id}: read_terminal has what it shows`, tab.id);
    else
      add(name, "web", `the web page in the tab ${tab.id}: read_page and screenshot_page have what it shows`, tab.id);
  }
  if (desktop) add(DESKTOP_MENTION, "desktop", "the apps on the screen of this computer: use the computer_* tools");
  for (const { name, said } of computers) {
    const called = computerMentionOf(said);
    if (called !== undefined)
      add(
        called,
        "computer",
        `another computer of the person's: use the computer_* tools or list_remote_tools with ${JSON.stringify({ computer: name })}`,
      );
  }
  for (const chat of chats) {
    const name = chatMentionOf(chat);
    const at = chat.noFolder ? "" : `, in ${chat.cwd}`;
    if (name !== undefined)
      add(name, "chat", `the chat ${chat.id}${at}: read_chat has what was said in it`, chat.agent, chat.id);
  }
  // Last: many have the name of something ordinary, and a terminal or a chat that is called so is nearer.
  for (const { id, name: called } of apps) {
    const name = appMentionOf(called);
    if (name !== undefined && !known.has(name.toLowerCase()))
      add(
        name,
        "app",
        `the app ${JSON.stringify(called)} (${id}) on this computer: use the computer_* tools with ${JSON.stringify({ app: called })}`,
        id,
      );
  }
  if (known.size === 0) return NOTHING;

  const pattern = mentionPattern(known.keys());
  const found = new Set(
    content.flatMap((block) =>
      block.type === "text" && isTheirs(block)
        ? [...block.text.matchAll(pattern)].map(([, name]) => name!.toLowerCase())
        : [],
    ),
  );
  if (found.size === 0) return NOTHING;
  const lines = [...found].flatMap((name) => known.get(name)!.map(({ is }) => `- @${name}: ${is}`));
  const text = `<veynode_context>\nWhat the person means with @ in this message:\n${lines.join("\n")}\n</veynode_context>`;
  return {
    blocks: [{ type: "text", text }],
    chats: [...found].flatMap((name) => known.get(name)!.flatMap(({ chat }) => chat ?? [])),
    mentions: [...found].map((name) => known.get(name)![0]!.mention),
  };
}

/** Notes in the prompt itself what its names are: it goes with it into the queue and the log. */
export const markMentions = (content: ContentBlock[], known: Mentionable): ContentBlock[] =>
  content.map((block) => {
    const { mentions } = mentionedIn([block], known);
    return mentions.length > 0 ? withMentions(block, mentions) : block;
  });
