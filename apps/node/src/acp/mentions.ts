import {
  appMentionOf,
  type BenchTab,
  chatMentionOf,
  computerMentionOf,
  type ContentBlock,
  DESKTOP_MENTION,
  type DesktopApp,
  elsewhereMentionOf,
  type FarMention,
  farMentionsOf,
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
  /** The other computers. */
  computers: ElsewhereMentionable[];
  /** It is the agent of a side chat, which can use nothing of these. */
  isAside?: boolean;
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

/** What stands behind a name. Without `mention` that is only a guess, and a page does not draw it as one. */
type Known = { is: string; mention?: Mention; chat?: string | undefined };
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

const theirsIn = (content: ContentBlock[]): Text[] =>
  content.flatMap((block) => (block.type === "text" && isTheirs(block) ? [block] : []));

/** Whether the person says something in it. */
export const hasTheirWords = (content: ContentBlock[]): boolean =>
  theirsIn(content).some(({ text }) => text.trim() !== "");

const NOTHING: Mentioned = { blocks: [], chats: [], mentions: [] };

/**
 * What the names after an @ in a prompt are, for the agent: the words only have the name. Files are not among them: their
 * path says it.
 */
export function mentionedIn(
  content: ContentBlock[],
  { servers, tabs, desktop, apps, computers, isAside = false, chats }: Mentionable,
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
  const others = elsewhere(computers);
  const farOf = (mention: FarMention): Known => ({ is: isFar(mention, computers, isAside), mention });

  const found = new Map<string, Known[]>();
  for (const block of theirsIn(content)) {
    const { text } = block;
    if (!text.includes("@")) continue;
    // What the person chose from the list is that, whatever its computer is called by now, and whoever has its name.
    const marked = new Map(farMentionsOf(block).map((one) => [one.name.toLowerCase(), [one]]));
    const names = new Set([...known.keys(), ...others.keys(), ...marked.keys()]);
    const phrases = isAside
      ? new Map<number, Guess>()
      : new Map(guessedIn(text, computers).map((one) => [one.at, one]));
    const all = new Map<number, [name: string, those: Known[]]>();
    for (const { 0: whole, 1: said = "", index: at } of names.size > 0 ? text.matchAll(mentionPattern(names)) : []) {
      const name = said.toLowerCase();
      const far = marked.get(name) ?? others.get(name) ?? [];
      const here = known.get(name) ?? [];
      if (far.length > 0) {
        all.set(at, [name, [...far.map(farOf), ...here]]);
        continue;
      }
      const behind = text.slice(at + whole.length);
      const there = computerBehind(behind, computers);
      // "@Notes on Mini" is not the app of that name here, also when nobody knows what it is.
      if (there) {
        all.set(at, [`${name} on ${there.said}`, [{ is: isAside ? NOT_ASIDE : guessAt(said, there.computer) }]]);
        continue;
      }
      const phrase = phrases.get(at);
      const isThing = here.some(({ mention }) => mention?.kind === "app" || mention?.kind === "server");
      // "@Firefox Developer Edition on Mini", and here is a Firefox.
      if (phrase && isThing)
        all.set(at, [phrase.name, [{ is: phrase.is }, ...here.map(({ is }) => ({ is: `or only @${name}: ${is}` }))]]);
      else all.set(at, [name, isThing && ON_SOMETHING.test(behind) ? here.map(withDoubt) : here]);
    }
    for (const [at, { name, is }] of phrases) if (!all.has(at)) all.set(at, [name, [{ is }]]);
    for (const [, [name, those]] of [...all].toSorted(([a], [b]) => a - b)) found.set(name, those);
  }
  if (found.size === 0) return NOTHING;
  const lines = [...found].flatMap(([name, all]) => all.map(({ is }) => `- @${name}: ${is}`));
  const text = `<veynode_context>\nWhat the person means with @ in this message:\n${lines.join("\n")}\n</veynode_context>`;
  return {
    blocks: [{ type: "text", text }],
    chats: [...found.values()].flatMap((all) => all.flatMap(({ chat }) => chat ?? [])),
    mentions: [...found.values()].flatMap(([first]) => first?.mention ?? []),
  };
}

const use = (args: Record<string, string>) => JSON.stringify(args);
const REMOTE_TOOLS = "list_remote_tools and use_remote_tool";
const NOT_ASIDE =
  "of another computer of the person's, which this side chat cannot use. Say so, and take nothing from here instead";
const GONE =
  "on a computer that is not among the person's others any more. Do not take what has its name on this one instead: ask them";

/** What is on another computer, by the names that the tools take now. */
function isFar({ kind, of = "", on, called = of }: FarMention, computers: ElsewhereMentionable[], isAside: boolean) {
  if (isAside) return NOT_ASIDE;
  const computer = computers.find(({ id }) => id === on)?.name;
  if (computer === undefined) return GONE;
  if (kind === "computer")
    return `another computer of the person's: use the computer_* tools or list_remote_tools with ${use({ computer })}`;
  if (kind === "server")
    return `the MCP server ${JSON.stringify(of)} on another computer of the person's: use ${REMOTE_TOOLS} with ${use({ computer, server: of })}`;
  return `the app ${JSON.stringify(called)} (${of}) on another computer of the person's: use the computer_* tools with ${use({ computer, app: called })}`;
}

/** The other computers, and the apps and servers that they have said they have, by their names in small letters. */
function elsewhere(computers: ElsewhereMentionable[]): Map<string, FarMention[]> {
  const all = new Map<string, FarMention[]>();
  const add = (name: string | undefined, mention: Omit<FarMention, "name">) => {
    const key = name?.toLowerCase();
    if (key !== undefined) all.set(key, [...(all.get(key) ?? []), { name: key, ...mention }]);
  };
  for (const { id: on, name: computer, offers } of computers) {
    add(computerMentionOf(computer), { kind: "computer", on });
    for (const of of offers?.servers ?? []) add(elsewhereMentionOf(of, computer), { kind: "server", of, on });
    for (const { id: of, name: called } of offers?.apps ?? [])
      add(elsewhereMentionOf(called, computer), { kind: "app", of, on, called });
  }
  return all;
}

const byName = (computers: ElsewhereMentionable[]): Map<string, ElsewhereMentionable> =>
  new Map(
    computers.flatMap((one) => {
      const name = computerMentionOf(one.name)?.toLowerCase();
      return name === undefined ? [] : [[name, one] as const];
    }),
  );

/** The computer that something is "on", in the words right behind its name. */
function computerBehind(behind: string, computers: ElsewhereMentionable[]) {
  const all = byName(computers);
  if (all.size === 0) return undefined;
  const said = new RegExp(`^ on (${oneOf(all.keys())})${NAME_END}`, "i").exec(behind)?.[1]?.toLowerCase();
  return said === undefined ? undefined : { said, computer: all.get(said)!.name };
}

/** It may be the name of a computer that is gone, or is called something else now. */
const ON_SOMETHING = /^ on [^\s<>@]/;
const withDoubt = (one: Known): Known => ({
  ...one,
  is: `${one.is}. Not if the words behind it name another computer: then ask the person which one they mean`,
});

const guessAt = (what: string, computer: string) =>
  `on another computer of the person's, and not on this one. An app: use the computer_* tools with ${use({ computer, app: what })}. Or else an MCP server: use ${REMOTE_TOOLS} with ${use({ computer, server: what })}`;

/** A few words without what ends a sentence or belongs to a path: nobody has said that there is something of that name. */
const WORD = '(?:[^\\s<>@,;:!?"/.，。、；：！？]|\\.(?=\\w))+';

type Guess = { at: number; name: string; on: string; is: string };

/** What may be a name "on" a computer that has not said lately what it has. */
function guessedIn(text: string, computers: ElsewhereMentionable[]): Guess[] {
  const all = byName(computers.filter(({ offers }) => offers?.isOld ?? true));
  if (all.size === 0 || !text.includes("@")) return [];
  const pattern = new RegExp(`${MENTION_START}(${WORD}(?: ${WORD}){0,4}?) on (${oneOf(all.keys())})${NAME_END}`, "gi");
  return [...text.matchAll(pattern)].map(({ 1: what = "", 2: where = "", index: at }) => {
    const { id: on, name: computer } = all.get(where.toLowerCase())!;
    const is = `perhaps something of that name ${guessAt(what, computer)}. It may also be a file or only the words`;
    return { at, name: `${what} on ${where}`.toLowerCase(), on, is };
  });
}

/** The computers that have to say what they have before it is known what these words name. */
export function toAskIn(content: ContentBlock[], computers: ElsewhereMentionable[]): string[] {
  const known = [...elsewhere(computers).keys()];
  const asked = theirsIn(content).flatMap((block) => {
    const names = [...known, ...farMentionsOf(block).map(({ name }) => name)];
    const left = names.length > 0 ? block.text.replace(mentionPattern(names), "") : block.text;
    return guessedIn(left, computers).map(({ on }) => on);
  });
  return [...new Set(asked)];
}

/** Notes in the prompt itself what its names are: it goes with it into the queue and the log. */
export const markMentions = (content: ContentBlock[], known: Mentionable): ContentBlock[] =>
  content.map((block) => {
    const { mentions } = mentionedIn([block], known);
    return mentions.length > 0 ? withMentions(block, mentions) : block;
  });
