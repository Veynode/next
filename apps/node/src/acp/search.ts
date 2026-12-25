import type { ContentBlock, FoundChat, SearchedUpTo, Session, SessionEvent } from "@veynode/protocol";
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
    const search = new Search(words, new Set(words.filter((word) => !about.includes(word))));
    try {
      await lookThrough(logOf(chat.id), (line) => {
        search.take(line);
        return !signal?.aborted;
      });
    } catch (error) {
      console.warn(`The log of ${chat.id} cannot be searched:`, error);
    }
    if (signal?.aborted) break;
    const best = search.end();
    if (best) found.push({ sessionId: chat.id, seq: best.seq, at: best.at, text: lineOf(best.text, words) });
    const next = i + 1 < left.length && (found.length >= MOST || performance.now() > until);
    if (next) return { found, next: { at: chat.updatedAt, id: chat.id } };
  }
  return { found };
}

const UPDATE = '"sessionUpdate":"';
/** A text in an entry has its quotes escaped, so this is never in one. */
const PROMPT = '"type":"prompt"';
const QUESTION = '"type":"question"';
const ANSWER = '"type":"answer"';
/** What the agent does ends what it was saying. A subagent does it beside that. */
const BETWEEN = new Set(["tool_call", "agent_thought_chunk", "notice"]);

/** Goes through one log, of which only the entries with words of somebody are read. */
class Search {
  readonly #words: string[];
  readonly #needed: ReadonlySet<string>;
  /** What the agent is saying: it comes a few letters at a time. */
  #open: (Message & { id: string | null | undefined }) | undefined;
  #best: (Message & { count: number }) | undefined;

  constructor(words: string[], needed: ReadonlySet<string>) {
    this.#words = words;
    this.#needed = needed;
  }

  take(line: Buffer): void {
    const kind = line.indexOf(UPDATE);
    if (kind >= 0) {
      const from = kind + UPDATE.length;
      const said = line.toString("latin1", from, line.indexOf('"', from));
      if (said === "agent_message_chunk") this.#say(line);
      else if (BETWEEN.has(said) && !line.includes('"parentToolUseId"')) this.#close();
      return;
    }
    if (!line.includes(PROMPT) && !line.includes(QUESTION) && !line.includes(ANSWER)) return;
    const event = read(line);
    if (event?.type === "prompt" && !event.again) this.#take(event, typedIn(event.content));
    if (event?.type === "question") this.#take(event, event.message);
    if (event?.type === "answer" && event.answer.kind === "form")
      this.#take(event, Object.values(event.answer.content).flat().join(", "));
  }

  end(): Message | undefined {
    this.#close();
    return this.#best;
  }

  #say(line: Buffer): void {
    const event = read(line);
    if (event?.type !== "update" || event.update.sessionUpdate !== "agent_message_chunk") return;
    const { content, messageId: id } = event.update;
    if (content.type !== "text" || isOfSubagent(event.update)) return;
    if (this.#open && (!id || !this.#open.id || id === this.#open.id)) {
      this.#open.text += content.text;
      return;
    }
    this.#close();
    if (content.text) this.#open = { seq: event.seq, at: event.at, text: content.text, id };
  }

  #close(): void {
    if (this.#open) this.#take(this.#open, this.#open.text);
  }

  #take({ seq, at }: Pick<Message, "seq" | "at">, text: string): void {
    this.#open = undefined;
    const low = folded(text);
    let count = 0;
    for (const word of this.#words) {
      if (low.includes(word)) count++;
      else if (this.#needed.has(word)) return;
    }
    if (count > 0 && count >= (this.#best?.count ?? 0)) this.#best = { seq, at, text, count };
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
