import { ALWAYS_FOR_TASK, type Allowance } from "@veynode/protocol";
import type { Asking, SessionEntry, SessionEvent, ToolCallUpdate, ToolKind } from "@veynode/protocol";
import { beginning } from "@veynode/protocol/printed";

import { relative, resolve, sep } from "node:path";

import { VEYNODE } from "../mcp/servers";

type Question = Extract<SessionEntry, { type: "permission" | "question" | "takeover" | "secret" }>;

/** What may stand beside a command and asks for nothing more. Codex adds the hosts and folders it wants opened. */
const HARMLESS = new Set(["command", "cwd", "description", "timeout", "run_in_background"]);

/** A list has room for so much. */
const LONGEST = 300;
const MOST_LINES = 6;

/** What a list says of a question. `events`: what the log has of the call before it. */
export function askingOf(asked: Question, events: SessionEvent[], at: number): Asking {
  const { requestId } = asked;
  if (asked.type === "question") return { requestId, at, text: cut(asked.message) };
  if (asked.type === "takeover") return { requestId, at, text: cut(asked.takeover.task) };
  if (asked.type === "secret") return { requestId, at, text: cut(asked.secret.what) };
  const { toolCall, options } = asked;
  const command = kindOf(toolCall, events) === "execute" ? commandOf(toolCall, events) : undefined;
  const text = command ?? said(toolCall, events, ({ title }) => title ?? undefined) ?? "";
  const [allow, another] = options.filter(({ kind }) => kind === "allow_once");
  const reject = options.find(({ kind }) => kind === "reject_once");
  // Nobody says yes to what they do not see, nor to one of two ways of it.
  const isPlain = command !== undefined && cut(command) === command.trim() && allow && !another && reject;
  return {
    requestId,
    at,
    text: cut(text),
    ...(isPlain && {
      command: {
        ...{ allow: allow.optionId, reject: reject.optionId },
        ...(options.some(({ optionId }) => optionId === ALWAYS_FOR_TASK) && { always: ALWAYS_FOR_TASK }),
      },
    }),
  };
}

export const kindOf = (toolCall: ToolCallUpdate, events: SessionEvent[]): ToolKind | undefined =>
  said(toolCall, events, ({ kind }) => kind ?? undefined);

type ClaudeMeta = { toolName?: string; mcpServer?: { name: string; source: string } };

/**
 * Whether the agent asks for this tool of the server it has from Veynode, and not of one with the same name in its own
 * settings. Only Claude Code says enough for that: with Codex a question can be put to another call of the same server.
 */
export function isOwnTool(name: string, toolCall: ToolCallUpdate, events: SessionEvent[]): boolean {
  const metaOf = ({ _meta }: ToolCallUpdate) => (_meta?.claudeCode ?? {}) as ClaudeMeta;
  const { mcpServer } = metaOf(toolCall);
  // "dynamic": it came with the session.
  if (mcpServer?.name !== VEYNODE || mcpServer.source !== "dynamic") return false;
  return said(toolCall, events, (call) => metaOf(call).toolName) === `mcp__${VEYNODE}__${name}`;
}

/** What an agent asks for may only say in the call before what it is. */
function said<T>(toolCall: ToolCallUpdate, events: SessionEvent[], read: (call: ToolCallUpdate) => T | undefined) {
  const now = read(toolCall);
  if (now !== undefined) return now;
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!;
    if (event.type !== "update") continue;
    const { update } = event;
    if (update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update") continue;
    if (update.toolCallId !== toolCall.toolCallId) continue;
    const before = read(update);
    if (before !== undefined) return before;
    if (update.sessionUpdate === "tool_call") return undefined;
  }
  return undefined;
}

function commandOf(toolCall: ToolCallUpdate, events: SessionEvent[]): string | undefined {
  const found = said(toolCall, events, ({ rawInput }) => {
    const input = (rawInput ?? {}) as Record<string, unknown>;
    if (typeof input.command !== "string" || !input.command.trim()) return undefined;
    return { command: input.command, isAll: Object.keys(input).every((name) => HARMLESS.has(name)) };
  });
  // Codex runs everything in a login shell. Within plain quotes is exactly what that runs.
  if (!found?.isAll) return undefined;
  const { command } = found;
  return /^\S*\/(?:ba|z)?sh -lc '([^']+)'$/.exec(command)?.[1] ?? command;
}

/**
 * What a yes to this can hold for in all runs of a task: this very command, changes to files in its folder, or one tool
 * of an MCP server. Undefined for all else, which is asked each time.
 */
export function allowanceOf(toolCall: ToolCallUpdate, events: SessionEvent[], folder: string): Allowance | undefined {
  const kind = kindOf(toolCall, events);
  if (kind === "execute") {
    const command = commandOf(toolCall, events)?.trim();
    if (!command) return undefined;
    const cwd = said(toolCall, events, ({ rawInput }) => (rawInput as { cwd?: string } | undefined)?.cwd);
    // Seen from its folder: without one of the person's, each run has a new one.
    const place = relative(folder, resolve(folder, cwd ?? "")) || ".";
    return { id: `run ${place} ${command}`, text: command };
  }
  if (kind === "edit") {
    const places = said(toolCall, events, ({ locations }) => (locations?.length ? locations : undefined));
    const isInside = (path: string) => {
      const from = relative(folder, resolve(folder, path));
      return from !== ".." && !from.startsWith(`..${sep}`) && resolve(from) !== from;
    };
    return places?.every(({ path }) => isInside(path)) ? { id: "edit", text: "Change files in its folder" } : undefined;
  }
  const tool = said(toolCall, events, ({ _meta }) => (_meta?.claudeCode as ClaudeMeta | undefined)?.toolName);
  const [, server, name] = /^mcp__(.+?)__(.+)$/.exec(tool ?? "") ?? [];
  return server && name ? { id: `tool ${tool}`, text: `${name} of ${server}` } : undefined;
}

/** What tools of Veynode's were before they were parted. */
const PARTED: Record<string, string> = {
  open_page: "open_tab",
  rename_chat: "change_chats",
  archive_chats: "change_chats",
};

/** Whether the person has allowed this for a task. What they allowed when it was a part of another tool still holds. */
export function isAllowedBy(allowed: Allowance[], wanted: Allowance | undefined): boolean {
  const own = `tool mcp__${VEYNODE}__`;
  const before = wanted?.id.startsWith(own) ? PARTED[wanted.id.slice(own.length)] : undefined;
  return allowed.some(({ id }) => id === wanted?.id || (before !== undefined && id === own + before));
}

export function cut(text: string): string {
  const lines = text.trim().split("\n");
  const short = lines.slice(0, MOST_LINES).join("\n");
  if (short.length > LONGEST) return `${beginning(short, LONGEST).trimEnd()}…`;
  return lines.length > MOST_LINES ? `${short}…` : short;
}
