import type { BenchTab, Session } from "./session";

/** The whole screen of the computer, among what can be named with an @. */
export const DESKTOP_MENTION = "Desktop";

/** What a tab is called after an @, in the page that offers it and for the node that finds it. Undefined: it cannot be. */
export function mentionOf(tab: BenchTab): string | undefined {
  if (tab.kind !== "terminal" && tab.kind !== "web") return undefined;
  const host = tab.kind === "web" && URL.canParse(tab.url) ? new URL(tab.url).host : "";
  return named(tab.title || host);
}

/** The same for another chat. Not a terminal, nor a side chat, which is in a tab of its own chat. */
export const chatMentionOf = ({ agent, parentSessionId, title }: Session): string | undefined =>
  agent === undefined || parentSessionId !== undefined ? undefined : named(title);

/** The same for another computer, by what it is called. */
export const computerMentionOf = (name: string): string | undefined => named(name);

/** The same for an app or an MCP server of another computer: here may be one of that name too. */
export function elsewhereMentionOf(name: string, computer: string): string | undefined {
  const [what, where] = [named(name), named(computer)];
  return what && where && `${what} on ${where}`;
}

/** The same for an app of the computer. */
export const appMentionOf = (name: string): string | undefined => named(name);

/**
 * Finds these names after an @, in capitals or not. The longest first, or "Terminal" is found in "Terminal 2". Not in an
 * address, a path or a longer name.
 */
export function mentionPattern(names: Iterable<string>): RegExp {
  return new RegExp(`${MENTION_START}(${oneOf(names)})${NAME_END}`, "gi");
}

/** Its parts, for a pattern of names that are not known. */
export const MENTION_START = "(?<![\\w@./-])@";
export const NAME_END = "(?![\\w/-]|\\.\\w)";
export const oneOf = (names: Iterable<string>): string =>
  [...names]
    .toSorted((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");

/** Whoever chose the title: no line breaks, and not as long as they like. */
function named(title: string): string | undefined {
  const name = title.replace(/[\s<>@]+/g, " ").trim();
  return [...name].slice(0, 60).join("").trim() || undefined;
}
