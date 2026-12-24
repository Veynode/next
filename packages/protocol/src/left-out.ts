import type { ToolCallContent, ToolKind } from "./acp";
import { stepPictureOf } from "./pictures";

/**
 * What a tool brought back can be a whole file, and is seldom looked at. Once a call has ended a page gets and keeps
 * only the beginning of a long text of it, and of a long diff what its line says. `session/call` has the rest.
 */

/** A text up to this long is never cut. */
const LONG = 1000;
const BEGINNING = 200;

/** What is known of a diff whose texts are left out. `before` and `after`: how long they are. */
export type LeftOut = { added: number; removed: number; before: number; after: number };

export const isLong = (length: number): boolean => length > LONG;

/**
 * A long text up to where it is cut, when `before` it there is so much already. A copy: a part of a string can keep all
 * of it in memory.
 */
export const beginningOf = (text: string, before = 0): string =>
  JSON.parse(JSON.stringify(text.slice(0, Math.max(0, BEGINNING - before)))) as string;

/** What is left out of a diff, or undefined when its texts are here. */
export const leftOutOf = (part: ToolCallContent): LeftOut | undefined =>
  (part._meta?.veynode as { leftOut?: LeftOut } | undefined)?.leftOut;

/** OpenCode gives no diff of a file it made, only what it wrote. Of one it wrote over, nobody says what was there. */
export function createdDiff(
  {
    kind,
    completed,
    path,
    written,
  }: { kind: ToolKind | undefined; completed: boolean; path: string | undefined; written: string | undefined },
  content: ToolCallContent[],
): ToolCallContent | undefined {
  if (kind !== "edit" || !completed || !path || written === undefined) return undefined;
  const made = content.some((part) => textOf(part).startsWith("Created file"));
  return made && content.every(({ type }) => type !== "diff") ? { type: "diff", path, newText: written } : undefined;
}

/** What a call brought back without its long texts. `more`: there were some. */
export function withoutLong(content: ToolCallContent[]): { content: ToolCallContent[]; more: boolean } {
  let more = false;
  const kept = content.flatMap((part): ToolCallContent[] => {
    if (part.type === "terminal") return [part];
    // Other pictures and files are for the agent: no page draws them.
    if (part.type === "content" && part.content.type !== "text")
      return part.content.type === "resource_link" || stepPictureOf(part) ? [part] : [];
    if (!isLong(part.type === "diff" ? (part.oldText?.length ?? 0) + part.newText.length : textOf(part).length))
      return [part];
    more = true;
    return [shortOf(part)];
  });
  return more || kept.length < content.length ? { content: kept, more } : { content, more };
}

const textOf = (part: ToolCallContent) =>
  part.type === "content" && part.content.type === "text" ? part.content.text : "";

function shortOf(part: ToolCallContent): ToolCallContent {
  if (part.type !== "diff") return { type: "content", content: { type: "text", text: beginningOf(textOf(part)) } };
  const { path, oldText, newText } = part;
  const leftOut: LeftOut = {
    ...linesChanged(oldText, newText),
    before: oldText?.length ?? 0,
    after: newText.length,
  };
  return { type: "diff", path, oldText: oldText ? "" : null, newText: "", _meta: { veynode: { leftOut } } };
}

function linesOf(text: string | null | undefined): string[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

/** Past this many changed lines that only moved, counting them exactly takes too long: all of them count. */
const MOST_MOVED = 3000;

/** How many lines an edit adds and removes, as a diff of the fewest has them. */
export function linesChanged(
  oldText: string | null | undefined,
  newText: string | null | undefined,
): Pick<LeftOut, "added" | "removed"> {
  const [before, after] = [linesOf(oldText), linesOf(newText)];
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++;
  const [old, now] = [before.slice(start, before.length - end), after.slice(start, after.length - end)];
  // A line that only one side has was added or removed in any case. What is left is short, also when all was rewritten.
  const [inOld, inNow] = [new Set(old), new Set(now)];
  const a = old.filter((line) => inNow.has(line));
  const b = now.filter((line) => inOld.has(line));
  const moved = distance(a, b);
  return {
    added: now.length - b.length + (moved + b.length - a.length) / 2,
    removed: old.length - a.length + (moved + a.length - b.length) / 2,
  };
}

/** The fewest lines to add and remove that make `b` of `a` (Myers). */
function distance(a: string[], b: string[]): number {
  const [n, m] = [a.length, b.length];
  if (n === 0 || m === 0) return n + m;
  // How far each diagonal gets with `d` changes.
  const reach = new Int32Array(2 * (n + m) + 3);
  const middle = n + m + 1;
  for (let d = 0; d <= Math.min(n + m, MOST_MOVED); d++)
    for (let k = -d; k <= d; k += 2) {
      const [left, right] = [reach[middle + k - 1]!, reach[middle + k + 1]!];
      let x = k === -d || (k !== d && left < right) ? right : left + 1;
      while (x < n && x - k < m && a[x] === b[x - k]) x++;
      reach[middle + k] = x;
      if (x >= n && x - k >= m) return d;
    }
  return n + m;
}
