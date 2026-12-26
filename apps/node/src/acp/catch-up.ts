import type { ContentBlock, SessionUpdate } from "@agentclientprotocol/sdk";
import type { SessionEntry } from "@veynode/protocol";

import { replayed } from "./replay";

const isEnd = (status: unknown): boolean => status === "completed" || status === "failed";

/** A text in pieces: whose it is, and what this one says. */
function pieceOf(update: SessionUpdate): { key: string; text: string } | undefined {
  if (update.sessionUpdate !== "agent_message_chunk" && update.sessionUpdate !== "agent_thought_chunk")
    return undefined;
  const { messageId, content, sessionUpdate } = update;
  return messageId && content.type === "text"
    ? { key: `${sessionUpdate} ${messageId}`, text: content.text }
    : undefined;
}

const callOf = (update: SessionUpdate) =>
  update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update" ? update : undefined;

const wordsOf = (content: ContentBlock[]): string =>
  content
    .map((block) => (block.type === "text" ? block.text : block.type))
    .join("\n")
    .trim();

/** What has no id is the same when it says the same. */
const looksOf = (update: SessionUpdate): string =>
  JSON.stringify([
    update.sessionUpdate,
    "content" in update ? update.content : "entries" in update ? update.entries : 0,
  ]);

/** What the log of a chat has of its agent's session. It is told each entry once, in their order. */
export class Known {
  /** By message. */
  readonly #texts = new Map<string, string>();
  /** The calls, and whether more may come of each. */
  readonly #calls = new Map<string, "open" | "over">();
  /** After the last thing with an id: the prompts, and what else has none. */
  #prompts: string[] = [];
  #others: string[] = [];

  add(entry: SessionEntry): void {
    if (entry.type === "prompt") this.#prompts.push(wordsOf(entry.content));
    // What a turn has left open does not go on.
    else if (entry.type === "turn_end" || entry.type === "error")
      for (const id of this.#calls.keys()) this.#calls.set(id, "over");
    if (entry.type !== "update") return;
    const { update } = entry;
    const [piece, call] = [pieceOf(update), callOf(update)];
    if (!piece && !call) return void this.#others.push(looksOf(update));
    this.#prompts = [];
    this.#others = [];
    if (piece) this.#texts.set(piece.key, (this.#texts.get(piece.key) ?? "") + piece.text);
    if (call && this.#calls.get(call.toolCallId) !== "over")
      this.#calls.set(call.toolCallId, isEnd(call.status) ? "over" : "open");
  }

  /**
   * What of the agent's whole history is not in the log: what comes after the last thing that is in both, the rest of a
   * text that goes on, and how a call ended. `works`: its last turn goes on.
   */
  missing(history: SessionUpdate[], works: boolean): SessionEntry[] {
    const last = history.findLastIndex((update) => {
      const [piece, call] = [pieceOf(update), callOf(update)];
      return (piece && this.#texts.has(piece.key)) || (call && this.#calls.has(call.toolCallId));
    });
    // There is nothing to go by. Rather nothing than all of it twice.
    if (last === -1 && (this.#texts.size > 0 || this.#calls.size > 0)) return [];
    const ended = new Set(
      history.flatMap((update) => (isEnd(callOf(update)?.status) ? callOf(update)!.toolCallId : [])),
    );
    const told = new Map<string, string>();
    const prompts = [...this.#prompts];
    const others = [...this.#others];
    const news: SessionUpdate[] = [];
    for (let i = 0; i < history.length; i++) {
      const update = history[i]!;
      if (update.sessionUpdate === "user_message_chunk") {
        const parts = [update];
        for (let next = history[i + 1]; next?.sessionUpdate === "user_message_chunk"; next = history[i + 1]) {
          if (next.messageId !== update.messageId) break;
          parts.push(next);
          i++;
        }
        if (i > last && !takeOut(prompts, wordsOf(parts.map(({ content }) => content)))) news.push(...parts);
        continue;
      }
      const [piece, call] = [pieceOf(update), callOf(update)];
      if (piece) {
        const known = this.#texts.get(piece.key);
        const before = told.get(piece.key) ?? "";
        const now = before + piece.text;
        told.set(piece.key, now);
        if (known === undefined) {
          if (i > last) news.push(update);
        } else if (now.startsWith(known) && now.length > known.length) {
          const text = now.slice(Math.max(known.length, before.length));
          // The end of a line is all that the two may differ in.
          if (text.trim()) news.push({ ...update, content: { type: "text", text } } as SessionUpdate);
        }
      } else if (call) {
        const known = this.#calls.get(call.toolCallId);
        const isRest = known === "open" && update.sessionUpdate === "tool_call_update" && ended.has(call.toolCallId);
        if (known === undefined ? i > last : isRest) news.push(update);
      } else if (i > last && !takeOut(others, looksOf(update))) news.push(update);
    }
    const entries = replayed(news);
    // It ends each time with that. Whether it is true is known here.
    if (works && entries.at(-1)?.type === "turn_end") entries.pop();
    return entries;
  }
}

function takeOut(from: string[], what: string): boolean {
  const at = from.indexOf(what);
  if (at >= 0) from.splice(at, 1);
  return at >= 0;
}
