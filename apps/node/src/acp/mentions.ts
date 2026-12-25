import {
  appMentionOf,
  type BenchTab,
  chatMentionOf,
  computerMentionOf,
  type ContentBlock,
  DESKTOP_MENTION,
  type DesktopApp,
  elsewhereMentionOf,
  type Mention,
  MENTION_START,
  mentionOf,
  mentionPattern,
  NAME_END,
  oneOf,
  readLetter,
  readSelection,
  type Session,
  withMentions,
} from "@veynode/protocol";

import type { Offers } from "../mcp/other-computer";

export type Mentionable = {
  /** The MCP servers the agent has, by name. */
  servers: string[];
  tabs: BenchTab[];
  /** It has the tools for the apps of this computer. */
  desktop: boolean;
  /** The apps of this computer, if it has these tools. */
  apps: DesktopApp[];
  /** The other computers whose apps it can ask for. */
  computers: ElsewhereMentionable[];
  /** The other chats. */
  chats: Session[];
};
/** `name`: what the tools take, and the page calls it. Without `offers` it has yet to say what it has. */
type ElsewhereMentionable = { id: string; name: string; offers?: Offers | undefined };
export type Mentioned = {
  /** What to tell the agent, if anything. */
  blocks: ContentBlock[];
  /** The chats among them, by id. */
  chats: string[];
  /** For the pages, one for each name. */
  mentions: Mention[];
};

/** What stands behind a name. */
type Known = { is: string; mention: Mention; chat?: string | undefined };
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

const wordsOf = (content: ContentBlock[]): string[] =>
  content.flatMap((block) => (block.type === "text" && isTheirs(block) ? [block.text] : []));

/** Whether the person says something in it. */
export const hasTheirWords = (content: ContentBlock[]): boolean => wordsOf(content).some((text) => text.trim() !== "");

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
  const known = new Map<string, Known[]>();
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
  for (const { name } of computers) {
    const called = computerMentionOf(name);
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
  for (const [name, all] of elsewhere(computers)) if (!known.has(name)) known.set(name, all);

  const found = new Map<string, Known[]>();
  for (const text of wordsOf(content)) {
    const here = new Map(unheardIn(text, computers).map((one) => [one.at, one]));
    const names = new Map<number, { name: string; all: Known[] }>(here);
    for (const { 1: name = "", index } of known.size > 0 ? text.matchAll(mentionPattern(known.keys())) : []) {
      // "@Notes on Mini" is not the app of that name here.
      if (here.get(index)?.what.toLowerCase() === name.toLowerCase()) continue;
      names.set(index, { name: name.toLowerCase(), all: known.get(name.toLowerCase())! });
    }
    for (const [, { name, all }] of [...names].toSorted(([a], [b]) => a - b)) found.set(name, all);
  }
  if (found.size === 0) return NOTHING;
  const lines = [...found].flatMap(([name, all]) => all.map(({ is }) => `- @${name}: ${is}`));
  const text = `<veynode_context>\nWhat the person means with @ in this message:\n${lines.join("\n")}\n</veynode_context>`;
  return {
    blocks: [{ type: "text", text }],
    chats: [...found.values()].flatMap((all) => all.flatMap(({ chat }) => chat ?? [])),
    mentions: [...found.values()].map((all) => all[0]!.mention),
  };
}

const use = (args: Record<string, string>) => JSON.stringify(args);
const REMOTE_TOOLS = "list_remote_tools and use_remote_tool";

/** The apps and servers that the other computers have said they have, by their names in small letters. */
function elsewhere(computers: ElsewhereMentionable[]): Map<string, Known[]> {
  const all = new Map<string, Known[]>();
  const add = (name: string | undefined, is: string, mention: Omit<Mention, "name">) => {
    const key = name?.toLowerCase();
    if (key !== undefined) all.set(key, [...(all.get(key) ?? []), { is, mention: { name: key, ...mention } }]);
  };
  for (const { id: on, name: computer, offers } of computers) {
    for (const server of offers?.servers ?? [])
      add(
        elsewhereMentionOf(server, computer),
        `the MCP server ${JSON.stringify(server)} on another computer of the person's: use ${REMOTE_TOOLS} with ${use({ computer, server })}`,
        { kind: "server", of: server, on },
      );
    for (const { id, name: app } of offers?.apps ?? [])
      add(
        elsewhereMentionOf(app, computer),
        `the app ${JSON.stringify(app)} (${id}) on another computer of the person's: use the computer_* tools with ${use({ computer, app })}`,
        { kind: "app", of: id, on },
      );
  }
  return all;
}

/** A few words without what ends a sentence or belongs to a path: nobody has said that there is something of that name. */
const WORD = '[^\\s<>@,;:!?"/.，。、；：！？]+';

/** Those that may have more than is known here, by their names in small letters. */
function withOldNews(computers: ElsewhereMentionable[]): Map<string, ElsewhereMentionable> {
  const all = new Map<string, ElsewhereMentionable>();
  for (const one of computers) {
    const name = computerMentionOf(one.name)?.toLowerCase();
    if (name !== undefined && (one.offers?.isOld ?? true)) all.set(name, one);
  }
  return all;
}

/** Names "on" a computer that has not said lately what it has. What they are is for the agent to find out. */
function unheardIn(text: string, computers: ElsewhereMentionable[]) {
  const all = withOldNews(computers);
  if (all.size === 0 || !text.includes("@")) return [];
  const pattern = new RegExp(`${MENTION_START}(${WORD}(?: ${WORD}){0,4}?) on (${oneOf(all.keys())})${NAME_END}`, "gi");
  return [...text.matchAll(pattern)].map(({ 1: what = "", 2: where = "", index: at }) => {
    const name = `${what} on ${where}`.toLowerCase();
    const { id: on, name: computer } = all.get(where.toLowerCase())!;
    const app = use({ computer, app: what });
    const is = `on another computer of the person's, which has not said yet what that is. An app: use the computer_* tools with ${app}. Or else an MCP server: use ${REMOTE_TOOLS} with ${use({ computer, server: what })}`;
    return { at, what, name, all: [{ is, mention: { name, kind: "app" as const, on } }] };
  });
}

/** The computers that have to say what they have before it is known what these words name. */
export function toAskIn(content: ContentBlock[], computers: ElsewhereMentionable[]): string[] {
  const all = withOldNews(computers);
  const texts = wordsOf(content).filter((text) => text.includes("@"));
  if (all.size === 0 || texts.length === 0) return [];
  const known = [...elsewhere(computers).keys()];
  // Any words: an app may be called what no pattern takes for a name.
  const pattern = new RegExp(`${MENTION_START}[^@\\n]{1,80}? on (${oneOf(all.keys())})${NAME_END}`, "gi");
  const asked = texts.flatMap((text) => {
    const left = known.length > 0 ? text.replace(mentionPattern(known), "") : text;
    return [...left.matchAll(pattern)].map(([, where]) => all.get(where!.toLowerCase())!.id);
  });
  return [...new Set(asked)];
}

/** Notes in the prompt itself what its names are: it goes with it into the queue and the log. */
export const markMentions = (content: ContentBlock[], known: Mentionable): ContentBlock[] =>
  content.map((block) => {
    const { mentions } = mentionedIn([block], known);
    return mentions.length > 0 ? withMentions(block, mentions) : block;
  });
