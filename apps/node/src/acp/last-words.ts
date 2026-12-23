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
    if (event?.type === "error") return cut(event.message.replace(/\s+/g, " "));
  }
  for (let end = events.length; ;) {
    const at = events.last(["words"], end);
    if (at === undefined) return undefined;
    end = at;
    // What a subagent said is about the call that it works for.
    const isOwn = (i: number) => events.reachOf(i) === Infinity;
    if (!isOwn(at)) continue;
    while (events.is(end, "more") && isOwn(end - 1)) end--;
    let text = "";
    for (const event of events.entries(end, at + 1)) {
      if (event.type === "update" && event.update.sessionUpdate === "agent_message_chunk")
        text += event.update.content.type === "text" ? event.update.content.text : "";
      if (text.length > ENOUGH) break;
    }
    const words = plain(text);
    if (words) return cut(words);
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
