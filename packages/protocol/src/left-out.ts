import type { ToolCallContent, ToolCallUpdate, ToolKind } from "./acp";
import { stepPictureOf } from "./pictures";

/**
 * What a tool brought back can be a whole file, and is seldom looked at. Once a call has ended a page gets and keeps
 * only the beginning of a long text of it, and of a long diff what its line says, and nothing that it does not read
 * (`toldCall`). `session/call` has the rest.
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

/** What a file was before a patch made `now` of it. Undefined when the two do not belong together. */
export function beforePatch(now: string, patch: string): string | undefined {
  const [, ...hunks] = patch.split(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@.*\n/m);
  if (hunks.length === 0) return undefined;
  const lines = now.split("\n");
  const before: string[] = [];
  let at = 0;
  for (let i = 0; i < hunks.length; i += 3) {
    const [first, count = "1", hunk = ""] = hunks.slice(i, i + 3);
    // Without lines of its own a hunk names the line before it.
    const start = Number(first) - (count === "0" ? 0 : 1);
    before.push(...lines.slice(at, start));
    at = start;
    const said = hunk.split("\n").filter((line) => /^[-+ ]/.test(line));
    // OpenCode takes away the indentation that all the lines have.
    const known = said.filter((line) => !line.startsWith("-"));
    const some = known.findIndex((line) => line.slice(1).trim() !== "");
    const whole = lines[start + some] ?? "";
    const indent = some < 0 ? "" : whole.slice(0, Math.max(0, whole.length - known[some]!.length + 1));
    for (const line of said) {
      const text = line.slice(1);
      const full = text.trim() === "" ? text : indent + text;
      if (line.startsWith("-")) before.push(full);
      else {
        const is = lines[at++];
        if (is?.trim() !== text.trim()) return undefined;
        if (line.startsWith(" ")) before.push(is);
      }
    }
  }
  return [...before, ...lines.slice(at)].join("\n");
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** What a page reads of what an agent gave its tool. A page that is to read more of it finds it only once it is here. */
export function inputOf(rawInput: unknown): { command?: string; description?: string; content?: string } {
  const { command, description, content } = record(rawInput);
  return {
    ...(typeof command === "string" && { command }),
    ...(typeof description === "string" && { description }),
    ...(typeof content === "string" && { content }),
  };
}

/**
 * The same of what is said beside a call: the call a subagent does it for, as Claude's adapter has it, what its command
 * printed (all of it, or what came to it) and how that ended, and what Veynode says of it.
 */
export type CallMeta = {
  claudeCode?: { parentToolUseId: string };
  terminal_output?: { data: string };
  terminal_output_delta?: { data: string };
  terminal_exit?: { exit_code: number };
  /** The adapters of Codex and Claude: it is no tool, but the context that is summarised. */
  jetbrains?: { air: { contextCompaction: Record<string, unknown> } };
  veynode?: Record<string, unknown>;
};
export function metaOf(meta: ToolCallUpdate["_meta"]): CallMeta {
  if (!meta) return {};
  const { parentToolUseId } = record(meta.claudeCode);
  const [whole, more] = [record(meta.terminal_output).data, record(meta.terminal_output_delta).data];
  const { exit_code } = record(meta.terminal_exit);
  const { contextCompaction } = record(record(meta.jetbrains).air);
  return {
    ...(typeof parentToolUseId === "string" && { claudeCode: { parentToolUseId } }),
    ...(typeof whole === "string" && { terminal_output: { data: whole } }),
    ...(typeof more === "string" && { terminal_output_delta: { data: more } }),
    ...(typeof exit_code === "number" && { terminal_exit: { exit_code } }),
    ...(contextCompaction !== undefined && { jetbrains: { air: { contextCompaction: record(contextCompaction) } } }),
    ...(meta.veynode !== undefined && { veynode: record(meta.veynode) }),
  };
}

/**
 * What a page gets of an update of a call that has ended. `kind`, `title`: the call's by now. `commands`: all it was said
 * to run. Its title is often the command, which is then not said twice. When the agent corrected the command all of them
 * stay: a page holds on to the last one it was told.
 */
export function toldCall(
  { toolCallId, status, locations, content, rawInput, _meta, ...said }: ToolCallUpdate,
  { kind, title, commands }: { kind: ToolKind | undefined; title: string | undefined; commands: ReadonlySet<string> },
): ToolCallUpdate {
  const { command, ...others } = inputOf(rawInput);
  const isTitle = kind === "execute" && [...commands].every((one) => one === title);
  const input = isTitle ? others : { ...(command !== undefined && { command }), ...others };
  const meta = metaOf(_meta);
  return {
    toolCallId,
    ...(said.kind && { kind: said.kind }),
    ...(said.title && { title: said.title }),
    ...(status && { status }),
    ...(locations && { locations }),
    ...(content && { content }),
    ...(Object.keys(input).length > 0 && { rawInput: input }),
    ...(Object.keys(meta).length > 0 && { _meta: meta }),
  };
}

/** The patch that OpenCode's relatives have beside what a call brought back. */
export function patchIn(rawOutput: unknown): string | undefined {
  const { diff } = (rawOutput as { metadata?: { diff?: unknown } } | null | undefined)?.metadata ?? {};
  return typeof diff === "string" ? diff : undefined;
}

/**
 * OpenCode gives no diff of a file it made or wrote over, only what it wrote. What was there before only Kilo says, with
 * a patch.
 */
export function writtenDiff(
  {
    kind,
    completed,
    path,
    written,
    patch,
  }: {
    kind: ToolKind | undefined;
    completed: boolean;
    path: string | undefined;
    written: string | undefined;
    patch: string | undefined;
  },
  content: ToolCallContent[],
): ToolCallContent | undefined {
  if (kind !== "edit" || !completed || !path || written === undefined) return undefined;
  if (content.some(({ type }) => type === "diff")) return undefined;
  if (content.some((part) => textOf(part).startsWith("Created file"))) return { type: "diff", path, newText: written };
  const oldText = patch === undefined ? undefined : beforePatch(written, patch);
  return oldText === undefined ? undefined : { type: "diff", path, oldText: oldText || null, newText: written };
}

/** What a call brought back without its long texts. `more`: there were some. */
export function withoutLong(content: ToolCallContent[]): { content: ToolCallContent[]; more: boolean } {
  let more = false;
  const kept = content.flatMap((part): ToolCallContent[] => {
    // For the agent, as other pictures and files are: no page draws them.
    if (part.type === "terminal") return [];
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
