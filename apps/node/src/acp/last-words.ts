import { beginning } from "@veynode/protocol/printed";

import { cut } from "./asking";
import type { Log } from "./log";

/** So much of a message is read: a link or a table may be long, and leave little of it. */
const ENOUGH = 2000;

/**
 * What the lists say of a chat: why its last turn failed, or else what its agent said last. Only how that begins, in
 * one line and in plain words.
 */
export function lastWords(events: Log): string | undefined {
  if (events.hasFailed) {
    const [event] = events.only(["error"], events.last(["error"]));
    // A title has no full stop, and what is said to it comes after an empty line.
    if (event?.type === "error")
      return cut(event.message.replace(/(?<=[^\s.:!?…])\n\s*\n\s*(?=\S)/g, ": ").replace(/\s+/g, " "));
  }
  for (const { text } of messagesBack(events, ENOUGH)) {
    const words = plain(text);
    if (words) return cut(words);
  }
  return undefined;
}

/** The whole of what the agent said last since it was asked, but no longer than `most`. */
export function lastMessage(events: Log, most: number): string | undefined {
  const asked = events.last(["prompt"]) ?? -1;
  for (const { at, text } of messagesBack(events, most)) {
    if (at < asked) return undefined;
    if (text.trim()) return text.length > most ? `${beginning(text, most)}…` : text;
  }
  return undefined;
}

/** What the agent itself said, the last first. `at`: where it began. Of a long one there is more than `enough`. */
function* messagesBack(events: Log, enough: number): Generator<{ at: number; text: string }> {
  for (let end = events.length; ;) {
    const at = events.last(["words"], end);
    if (at === undefined) return;
    end = at;
    // What a subagent said is about the call that it works for.
    const isOwn = (i: number) => events.reachOf(i) === Infinity;
    if (!isOwn(at)) continue;
    while (events.is(end, "more")) {
      let before = end - 1;
      while (events.isAllowance(before)) before--;
      if (!isOwn(before)) break;
      end = before;
    }
    let text = "";
    for (const event of events.entries(end, at + 1)) {
      if (event.type === "update" && event.update.sessionUpdate === "agent_message_chunk")
        text += event.update.content.type === "text" ? event.update.content.text : "";
      if (text.length > enough) break;
    }
    yield { at: end, text };
  }
}

/** Markdown as one line of words. A list keeps its numbers, and code what is in it. */
export function plain(markdown: string): string {
  return markdown
    .replace(/^\s*(?:```|~~~).*$/gm, "")
    .replace(/^[\s|:-]+$/gm, "")
    .replace(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)\s]*(?:\s[^)]*)?\)/g, "$1")
    .replace(/(\*\*|__|~~|`+)(.+?)\1/g, "$2")
    .replace(/(?<![\w*])([*_])(?=\S)([^*_\n]+?)(?<=\S)\1(?![\w*])/g, "$2")
    .replace(/^\s*\||\|\s*$/gm, "")
    .replace(/\s*\|\s*/g, " · ")
    .replace(/\s+/g, " ")
    .trim();
}
