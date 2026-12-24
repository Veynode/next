import {
  beginningOf,
  type ContentBlock,
  filesIn,
  isLong,
  outlivesTurn,
  patchIn,
  type SessionEvent,
  type SessionState,
  type SessionUpdate,
  type ToolCallContent,
  type ToolCallUpdate,
  type ToolKind,
  withoutLong,
  writtenDiff,
} from "@veynode/protocol";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import type { Log } from "./log";

/** What the log has of a tool call, as far as it says what can be left out of it. */
type Call = {
  /** What runs or waits for an answer is looked at: that stays whole. */
  ended: boolean;
  outlivesTurn: boolean;
  kind: ToolKind | undefined;
  completed: boolean;
  path: string | undefined;
  written: string | undefined;
  patch: string | undefined;
  content: ToolCallContent[];
  /** Of a file it wrote OpenCode has no diff (see `writtenDiff`): the one that goes in the place of what it says. */
  diffs: Map<ToolCallContent[], ToolCallContent[]>;
  /** How much its command printed, and how much of that a page gets. */
  printed: number;
  sent: number;
};

/** The tool call an entry of the log is about. */
export function callIn(event: SessionEvent): ToolCallUpdate | undefined {
  if (event.type === "permission") return event.toolCall;
  if (event.type !== "update") return undefined;
  const { update } = event;
  return update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update" ? update : undefined;
}

/** All the log has of one tool call. */
export function callOf(log: Log, toolCallId: string): SessionEvent[] {
  const about = log.about(toolCallId);
  if (about.length === 0) throw new Error("This step is not in the chat any more");
  return about;
}

/** The files that a call which has gone through made or changed, as far as the agent says. `about`: all there is of it. */
export const changedIn = (about: SessionEvent[]): string[] =>
  [...callsOf(about).values()].flatMap(({ completed, content, diffs }) =>
    completed ? (diffs.get(content) ?? content).flatMap((part) => (part.type === "diff" ? [part.path] : [])) : [],
  );

/** Whether the agent made or changed this file in the conversation, as far as it says. */
export function wrote(log: Log, cwd: string, path: string): boolean {
  for (const call of log.changes()) if (changedIn(call).some((file) => resolve(cwd, file) === path)) return true;
  return false;
}

/** Whether the person sent this file with a prompt, or with one that waits. */
export function sent(log: Log, waiting: SessionState["queue"], path: string): boolean {
  const uri = pathToFileURL(path).href;
  const isIn = ({ content }: { content: ContentBlock[] }) =>
    content.some((block) => block.type === "resource_link" && block.uri === uri);
  if (waiting.some(isIn)) return true;
  for (const prompt of log.only(["prompt"]) as Generator<Extract<SessionEvent, { type: "prompt" }>>)
    if (isIn(prompt)) return true;
  return false;
}

/** Whether the agent has linked to this file in what it said, or has its path in backticks. Either may have come in pieces. */
export function linkedTo(log: Log, cwd: string, path: string): boolean {
  /** By who said it: a subagent may say something while the agent does. */
  const said = new Map<string | undefined, string>();
  for (const { update } of log.only(["words"]) as Generator<Extract<SessionEvent, { type: "update" }>>)
    if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text")
      said.set(parentOf(update), (said.get(parentOf(update)) ?? "") + update.content.text);
  const isIt = (file: string) => resolve(cwd, file.replace(/^~(?=\/)/, homedir())) === path;
  return [...said.values()].some((text) => filesIn(text).some(isIt));
}

/**
 * What came to the log last, as `outline` has it, with pieces of one text together. `news` are the last entries: only what
 * the log has of the calls in them that have ended is read again.
 */
export function outlineOf(log: Log, news: SessionEvent[]): SessionEvent[] {
  const [first] = news;
  if (!first) return [];
  return joined(outline([...earlierOf(log, news, first.seq), ...news], first.seq - 1));
}

/** What the log has before `seq` of the calls in these entries. Nothing of those that run: they stay as they are. */
export function earlierOf(log: Log, news: SessionEvent[], seq: number): SessionEvent[] {
  const calls = new Set(news.flatMap((event) => callIn(event)?.toolCallId ?? []));
  // Which of them go on after the turn may be said before.
  const hasEnd = news.some(({ type }) => type === "turn_end" || type === "error");
  return [...calls].flatMap((id) =>
    log.isRunning(id) && !hasEnd ? [] : log.about(id).filter((event) => event.seq < seq),
  );
}

/** The words of an update that is a piece of what the agent says or thinks. */
function piece(event: SessionEvent | undefined) {
  if (event?.type !== "update") return undefined;
  const { update } = event;
  if (update.sessionUpdate !== "agent_message_chunk" && update.sessionUpdate !== "agent_thought_chunk")
    return undefined;
  // The page passes over an empty one, so a text must not begin with it.
  return update.content.type === "text" && update.content.text ? { update, content: update.content } : undefined;
}

/** Pieces of one text that follow each other become one entry. */
export function joined(events: SessionEvent[]): SessionEvent[] {
  const all: SessionEvent[] = [];
  /** The last of them, while its pieces come. */
  let open: { event: SessionEvent; words: string[]; as: string } | undefined;
  const close = () => {
    const last = open && piece(open.event);
    if (open && last && open.words.length > 1)
      all[all.length - 1] = {
        ...open.event,
        type: "update",
        update: { ...last.update, content: { ...last.content, text: open.words.join("") } },
      };
    open = undefined;
  };
  for (const event of events) {
    const now = piece(event);
    /** Only what is alike but for the words is one text. */
    const as = now && JSON.stringify([now.update, now.content], (key, value: unknown) => (key === "text" ? "" : value));
    if (open && now && as === open.as) {
      open.words.push(now.content.text);
      open.event = { ...open.event, until: event.until ?? event.seq };
      continue;
    }
    close();
    all.push(event);
    if (now && as !== undefined) open = { event, words: [now.content.text], as };
  }
  close();
  return all;
}

/** The log after `after`, without the long texts of the calls that have ended (see `left-out.ts` of the protocol). */
export function outline(events: SessionEvent[], after: number): SessionEvent[] {
  const calls = callsOf(events);
  return events.flatMap((event) => {
    const said = callIn(event);
    const call = said && calls.get(said.toolCallId);
    // The text of a plan is always shown.
    const short = said && call?.ended && call.kind !== "switch_mode" ? withoutLongTexts(said, call) : undefined;
    if (event.seq <= after) return [];
    if (!short) return [event];
    if (event.type === "permission") return [{ ...event, toolCall: short }];
    if (event.type !== "update") return [event];
    const { sessionUpdate } = event.update;
    return [{ ...event, update: { ...short, sessionUpdate } as SessionUpdate }];
  });
}

function callsOf(events: SessionEvent[]): Map<string, Call> {
  const calls = new Map<string, Call>();
  const open = new Set<Call>();
  for (const event of events) {
    // As a page has it: what still ran then does not any more, except what outlives the turn.
    if (event.type === "turn_end" || event.type === "error")
      for (const call of open)
        if (!call.outlivesTurn || event.type === "error") {
          call.ended = true;
          open.delete(call);
        }
    const said = callIn(event);
    if (!said) continue;
    let call = calls.get(said.toolCallId);
    if (!call) {
      call = {
        ended: false,
        outlivesTurn: false,
        kind: undefined,
        completed: false,
        path: undefined,
        written: undefined,
        patch: undefined,
        content: [],
        diffs: new Map(),
        printed: 0,
        sent: 0,
      };
      calls.set(said.toolCallId, call);
      open.add(call);
    }
    call.kind = said.kind ?? call.kind;
    call.outlivesTurn ||= outlivesTurn(said);
    if (said.locations) call.path = said.locations[0]?.path;
    const { content } = record(said.rawInput);
    if (typeof content === "string") call.written = content;
    call.content = said.content ?? call.content;
    if (said.status) {
      call.completed = said.status === "completed";
      call.ended = said.status === "completed" || said.status === "failed";
      if (call.ended) open.delete(call);
      else open.add(call);
    }
    call.patch = patchIn(said.rawOutput) ?? call.patch;
    const diff = call.diffs.has(call.content) ? undefined : writtenDiff(call, call.content);
    if (diff) call.diffs.set(call.content, [diff]);
    const { whole, more } = printedIn(said);
    call.printed = whole?.length ?? call.printed + (more?.length ?? 0);
  }
  return calls;
}

function withoutLongTexts(all: ToolCallUpdate, call: Call): ToolCallUpdate {
  const { rawOutput: _, rawInput, content, ...said } = all;
  const short: ToolCallUpdate = { ...said };
  const meta = { ...said._meta };
  let left = false;
  if (rawInput !== undefined) short.rawInput = withoutLongInput(rawInput);
  if (content) {
    const { content: kept, more } = withoutLong(call.diffs.get(content) ?? content);
    short.content = kept;
    left = more;
  }
  const { whole, more } = printedIn(said);
  if (isLong(call.printed) || isLong(whole?.length ?? 0)) {
    if (whole !== undefined) {
      const data = beginningOf(whole);
      call.sent = data.length;
      meta.terminal_output = { ...record(meta.terminal_output), data };
      left = true;
    } else if (more !== undefined) {
      const data = beginningOf(more, call.sent);
      call.sent += data.length;
      meta.terminal_output_delta = { ...record(meta.terminal_output_delta), data };
      left = true;
    }
  }
  if (left) meta.veynode = { ...record(meta.veynode), more: true };
  if (left || said._meta) short._meta = meta;
  return short;
}

/** The command is on its card and its line: that stays as it is. */
function withoutLongInput(input: unknown): unknown {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return undefined;
  return Object.fromEntries(
    Object.entries(input).filter(([name, value]) => name === "command" || !isLong(JSON.stringify(value)?.length ?? 0)),
  );
}

/** What a command printed, in the adapters' own fields: all of it, or what came to it. */
function printedIn({ _meta }: ToolCallUpdate): { whole: string | undefined; more: string | undefined } {
  const [whole, more] = [record(_meta?.terminal_output).data, record(_meta?.terminal_output_delta).data];
  return {
    whole: typeof whole === "string" ? whole : undefined,
    more: typeof more === "string" ? more : undefined,
  };
}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** The call a subagent does this for (as `parentOf` of the chat's `timeline.ts`). */
export function parentOf({ _meta }: { _meta?: { [key: string]: unknown } | null | undefined }): string | undefined {
  const id = record(_meta?.claudeCode).parentToolUseId;
  return typeof id === "string" ? id : undefined;
}
