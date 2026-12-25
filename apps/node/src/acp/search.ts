import type { ContentBlock, FoundChat, FoundMessage, SearchedUpTo, Session, SessionEvent } from "@veynode/protocol";
import { aboutChat, folded, wordsIn } from "@veynode/protocol/search";

import { lookThrough } from "../store/log-file";
import { plain } from "./last-words";
import { isOfSubagent } from "./session-state";

/** An answer has what was found in this time, or so many. The page then asks on, or the person has typed on. */
const ANSWER_MS = 250;
const MOST = 20;
/** Of a line that has what was looked for in it, and before that. On a phone some 40 are seen. */
const LONGEST = 160;
const BEFORE = 16;
/** So many messages of one chat are found, the newest. */
const MOST_IN_ONE = 1000;

type Message = { seq: number; at: number; text: string };

/**
 * Finds what the person and the agents said in these chats, those used last first: of each the last message that has most
 * of the words. The others may be in its title, its folder or the name of its agent. Nothing of it is kept, as reading the
 * logs is fast enough: 200 MB in less than a second.
 */
export async function searchChats(
  chats: Session[],
  {
    text,
    after,
    namesOf = () => [],
    logOf,
    signal,
  }: {
    text: string;
    /** Up to where the answer before went. */
    after?: SearchedUpTo | undefined;
    /** What else its agent and this computer are called. */
    namesOf?: (chat: Session) => string[];
    logOf: (id: string) => string;
    signal?: AbortSignal;
  },
): Promise<{ found: FoundChat[]; next?: SearchedUpTo }> {
  const words = wordsIn(text);
  const until = performance.now() + ANSWER_MS;
  const found: FoundChat[] = [];
  const isLeft = ({ updatedAt, id }: Session) =>
    !after || updatedAt < after.at || (updatedAt === after.at && id > after.id);
  const left = chats
    .filter((chat) => chat.agent !== undefined && isLeft(chat))
    .sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));
  for (const [i, chat] of left.entries()) {
    const about = aboutChat(chat, ...namesOf(chat));
    const needed = new Set(words.filter((word) => !about.includes(word)));
    let best: (Message & { count: number }) | undefined;
    try {
      await eachMessage(logOf(chat.id), signal, (message) => {
        const has = wordsOf(message, words);
        if (words.some((word) => needed.has(word) && !has.has(word))) return;
        if (has.size > 0 && has.size >= (best?.count ?? 0)) best = { ...message, count: has.size };
      });
    } catch (error) {
      console.warn(`The log of ${chat.id} cannot be searched:`, error);
    }
    if (signal?.aborted) break;
    if (best) found.push({ sessionId: chat.id, seq: best.seq, at: best.at, text: lineOf(best.text, words) });
    const next = i + 1 < left.length && (found.length >= MOST || performance.now() > until);
    if (next) return { found, next: { at: chat.updatedAt, id: chat.id } };
  }
  return { found };
}

/**
 * Finds all the messages of one chat that have each of the words, oldest first. It fails when it is not to go on: some of
 * them would look like all. `orMost`: when none has them all, those that have the most of them, as `searchChats` does. The
 * others may be in what the chat is called.
 */
export async function findInChat(
  log: string,
  text: string,
  { orMost = false, signal }: { orMost?: boolean | undefined; signal?: AbortSignal } = {},
): Promise<{ found: FoundMessage[]; more?: true }> {
  const words = wordsIn(text);
  let found: FoundMessage[] = [];
  let most = orMost ? 1 : Math.max(1, words.length);
  let more = false;
  /** An answer to a question may come while a message goes on that began before it. */
  const newest = () => {
    found.sort((a, b) => a.seq - b.seq);
    if (found.length <= MOST_IN_ONE) return;
    found = found.slice(-MOST_IN_ONE);
    more = true;
  };
  await eachMessage(log, signal, (message) => {
    const { size } = wordsOf(message, words);
    if (size < most) return;
    if (size > most) [found, most, more] = [[], size, false];
    found.push({ seq: message.seq, at: message.at });
    if (found.length >= 2 * MOST_IN_ONE) newest();
  });
  if (signal?.aborted) throw new Error("Something else is looked for now");
  newest();
  return more ? { found, more } : { found };
}

/** Those of the words that a message has. */
function wordsOf({ text }: Message, words: string[]): Set<string> {
  const low = folded(text);
  return new Set(words.filter((word) => low.includes(word)));
}

/** Hands over what the person and the agent said in a log, until it is not to go on. */
async function eachMessage(
  log: string,
  signal: AbortSignal | undefined,
  each: (message: Message) => void,
): Promise<void> {
  const messages = new Messages(each);
  await lookThrough(log, (line) => {
    if (signal?.aborted) return false;
    messages.take(line);
    return true;
  });
  if (!signal?.aborted) messages.end();
}

const UPDATE = '"sessionUpdate":"';
/** What the agent does ends what it was saying. A subagent does it beside that. */
const BETWEEN = new Set(["tool_call", "agent_thought_chunk", "notice"]);
/** The other entries that somebody's words are in, or that end what the agent was saying. */
const OTHERS = ["prompt", "question", "answer", "turn_end", "error", "takeover", "secret", "agent", "branch"].map(
  // A text in an entry has its quotes escaped, so this is never in one.
  (type) => `"type":"${type}"`,
);

/** Goes through one log, of which only the entries with words of somebody are read. A message is as the page draws it. */
class Messages {
  readonly #each: (message: Message) => void;
  /** What the agent is saying: it comes a few letters at a time. `ended`: its turn is over. */
  #open: (Message & { id: string | null | undefined; ended?: true }) | undefined;
  /** The last entry that was read: one that was written in part and then again is there twice. */
  #last = 0;

  constructor(each: (message: Message) => void) {
    this.#each = each;
  }

  take(line: Buffer): void {
    const kind = line.indexOf(UPDATE);
    if (kind >= 0) {
      const from = kind + UPDATE.length;
      const said = line.toString("latin1", from, line.indexOf('"', from));
      if (said === "agent_message_chunk") this.#say(line);
      else if (BETWEEN.has(said) && !line.includes('"parentToolUseId"')) this.end();
      return;
    }
    if (!OTHERS.some((type) => line.includes(type))) return;
    const event = this.#read(line);
    if (!event) return;
    const { seq, at } = event;
    switch (event.type) {
      case "prompt":
        // The turn that failed goes on: nobody said anything.
        if (event.again) return;
        this.end();
        return this.#each({ seq, at, text: typedIn(event.content) });
      case "question":
        this.end();
        return this.#each({ seq, at, text: event.message });
      case "answer":
        // It is drawn where the question is, and ends nothing.
        if (event.answer.kind === "form")
          this.#each({ seq, at, text: Object.values(event.answer.content).flat().join(", ") });
        return;
      case "turn_end":
        if (event.stopReason !== "end_turn") this.end();
        else if (this.#open) this.#open.ended = true;
        return;
      case "error":
      case "takeover":
      case "secret":
      case "agent":
      case "branch":
        this.end();
    }
  }

  /** What the agent was saying is whole. */
  end(): void {
    const open = this.#open;
    this.#open = undefined;
    if (open) this.#each({ seq: open.seq, at: open.at, text: open.text });
  }

  #say(line: Buffer): void {
    const event = this.#read(line);
    if (event?.type !== "update" || event.update.sessionUpdate !== "agent_message_chunk") return;
    const { content, messageId: id } = event.update;
    if (isOfSubagent(event.update)) return;
    // A picture or a file that it shows.
    if (content.type !== "text") return this.end();
    if (!content.text) return;
    // Without a name for it, the turn's end is that of the message.
    if (this.#open && (id && this.#open.id ? id === this.#open.id : !this.#open.ended)) {
      this.#open.text += content.text;
      return;
    }
    this.end();
    this.#open = { seq: event.seq, at: event.at, text: content.text, id };
  }

  #read(line: Buffer): SessionEvent | undefined {
    const event = read(line);
    if (!event || !(event.seq > this.#last)) return undefined;
    this.#last = event.seq;
    return event;
  }
}

function read(line: Buffer): SessionEvent | undefined {
  try {
    return JSON.parse(line.toString("utf8")) as SessionEvent;
  } catch {
    // A crash cut it short.
    return undefined;
  }
}

/** What a program, an app or another agent put into a prompt, and what a command printed, each on lines of its own. */
const ADDED = /^<([a-z]\w*[-_][\w-]*)(?:\s[^>\n]*)?>([\s\S]*?)<\/\1[^>\n]*>[ \t]*$\n?/gm;
/** But a command is what the person typed. */
const TYPED = new Set(["bash-input", "command-name", "command-args"]);

/** The words the person wrote. */
export const typedIn = (content: ContentBlock[]): string =>
  content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("\n")
    .replace(ADDED, (_, tag: string, inside: string) => (TYPED.has(tag) ? `${inside}\n` : ""))
    .trim();

/** The part of a message that has the first of the words, in one line. */
function lineOf(text: string, words: string[]): string {
  const said = plain(text);
  // An address that a link leads to, for example, is not in that.
  const line = words.every((word) => !folded(text).includes(word) || folded(said).includes(word))
    ? said
    : text.replace(/\s+/g, " ").trim();
  const letters = Array.from(line.normalize("NFC"));
  const low = letters.map(folded);
  const all = low.join("");
  const places = words.map((word) => all.indexOf(word)).filter((place) => place >= 0);
  let at = 0;
  // Folded, a letter may be longer or shorter.
  for (let left = Math.min(...places); at < low.length && left > 0; at++) left -= low[at]!.length;
  const from = at <= BEFORE ? 0 : at - BEFORE;
  return `${from > 0 ? "…" : ""}${letters
    .slice(from, from + LONGEST)
    .join("")
    .trim()}`;
}
