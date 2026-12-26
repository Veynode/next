import { RequestError, type SessionUpdate } from "@agentclientprotocol/sdk";
import type { ContentBlock, Failure, SessionEvent, SessionState } from "@veynode/protocol";

import type { Log } from "./log";
import { withAgentsWords } from "./mentions";

/**
 * What an agent says went wrong, sorted by its adapter. Not in ACP, but what Claude's and Codex's agreed on. They send
 * it to a client with this capability, and to any other the same in English, as if the model had said it.
 */
export const FAILURES = "sessionFailure";

/** The part of it that is used here. */
type Said = {
  category: string;
  /** `warning`: the agent tries again by itself. */
  severity: string;
  title: string;
  details?: string;
  resetsAt?: string;
  /** What could help. Only by that a limit of requests, of the account and of the chat are told apart. */
  actions?: string[];
};

/** An agent ended before it was ready. The message has what it wrote then, which may be pages of code. */
export class NotStarted extends Error {}

export const AUTH_REQUIRED = -32000;
const USED_UP = -32003;

const saidIn = (meta: unknown): Said | undefined =>
  (meta as { jetbrains?: { air?: { sessionFailure?: Said } } } | null | undefined)?.jetbrains?.air?.sessionFailure;

function kindOf({ category, actions = [] }: Said): Failure["kind"] {
  switch (category) {
    case "limit":
      return actions.includes("new_session") ? "full" : actions.includes("retry") ? "busy" : "limit";
    case "access":
      return "sign_in";
    case "connection":
    case "service":
    case "request":
      return category;
    default:
      return "other";
  }
}

const timeOf = (time: unknown): number | undefined => (typeof time === "string" && Date.parse(time)) || undefined;

/**
 * What `_meta` says went wrong for good. `retrying`: what the agent tried until then. Claude Code knows only by that
 * that the network is down, and at the end calls it a problem of the service.
 */
export function failureIn(meta: unknown, agent: string, retrying?: SessionState["retrying"]): Failure | undefined {
  const said = saidIn(meta);
  if (said?.severity !== "error") return undefined;
  const kind = kindOf(said);
  const words = [said.title, said.details].filter(Boolean).join("\n\n");
  return { kind: kind === "service" ? (retrying ?? kind) : kind, agent, words, resetsAt: timeOf(said.resetsAt) };
}

/** Some models of an agent need an account or a key, though the agent does without. Nothing but its words says so. */
export const wantsSignIn = ({ kind, words = "" }: Failure): boolean =>
  kind === "sign_in" ||
  (kind === "other" &&
    /\b((sign|log)(ged)?[ -]?in|(api|auth)[ _-]?key|401|unauthori[sz]ed|unauthenticated)\b/i.test(words));

/** What an agent's error is about, as it refused to answer a request. Undefined for one that is none of the agent's. */
export function failureOf(error: unknown, agent: string): Failure | undefined {
  if (error instanceof NotStarted) return { kind: "other", agent, words: error.message };
  if (!(error instanceof RequestError)) return undefined;
  if (error.code === AUTH_REQUIRED) return { kind: "sign_in", agent };
  const data = (error.data ?? {}) as { _meta?: unknown; details?: unknown; resetsAt?: unknown };
  const said = failureIn(data._meta, agent);
  const failure = said ?? {
    kind: error.code === USED_UP ? "limit" : "other",
    agent,
    // ACP's library begins with what only a program wants to know.
    words: typeof data.details === "string" ? data.details : error.message.replace(/^Internal error: /, ""),
  };
  return { ...failure, resetsAt: failure.resetsAt ?? timeOf(data.resetsAt) };
}

/** What the agent tries to get through to again, if an update says so. */
export function retryIn(update: SessionUpdate): SessionState["retrying"] {
  const said = saidIn(update._meta);
  if (said?.severity !== "warning") return undefined;
  const { category } = said;
  return category === "connection" ? category : category === "service" || category === "limit" ? "service" : undefined;
}

/** It in one text, for whoever only reads that: another agent, or a page of before. */
export function sentenceOf({ kind, agent, words, advice }: Failure): string {
  if (kind === "sign_in") return `${agent} is not signed in. ${advice} Then send the message again.`;
  if (kind === "restarted") return "Veynode was restarted while the agent worked. Send a message to go on.";
  if (kind === "stopped")
    return words ? `${agent} stopped: ${words}` : `${agent} stopped unexpectedly. Send a message to go on.`;
  return words ?? `${agent} could not go on`;
}

/** Why the last turn failed, if it did. */
function lastFailure(log: Log): Failure | undefined {
  if (!log.hasFailed) return undefined;
  const [event] = log.only(["error"], log.last(["error"]));
  return event?.type === "error" ? event.failure : undefined;
}

/** Whether the last turn failed for want of a sign-in. */
export function lackedSignIn(log: Log): boolean {
  const failure = lastFailure(log);
  return failure !== undefined && wantsSignIn(failure);
}

/** When the limit is over that the last turn reached. Undefined when it reached none, or nobody knows. */
export function resetIn(log: Log): number | undefined {
  const failure = lastFailure(log);
  return failure?.kind === "limit" ? failure.resetsAt : undefined;
}

/** Whether another turn now would fail as the last one did, until the limit is over or the person has signed in. */
export function wouldFailToo(log: Log): boolean {
  const kind = lastFailure(log)?.kind;
  return kind === "limit" || kind === "sign_in";
}

const GO_ON: ContentBlock[] = [{ type: "text", text: "Continue" }];
const AFTER_RESTART: ContentBlock[] = [
  withAgentsWords(
    "Veynode was restarted while you worked. That ended what you had running then: commands, subagents, questions to me. " +
      "First look how far you got, as some of it may be done already: do not repeat a step before you know. Then finish what I asked for, " +
      "and ask me again what you still need to know.",
  ),
];

/**
 * What to ask for once more after the turn that failed last: the same, or to go on when something was done of it.
 * Undefined when none failed.
 */
export function onceMore(log: Log): ContentBlock[] | undefined {
  const end = log.last(["error"]);
  if (end === undefined || !log.hasFailed) return undefined;
  const asked: ContentBlock[][] = [];
  let first = end;
  for (let i = log.last(["prompt"], end); i !== undefined; i = log.last(["prompt"], i)) {
    const [event] = [...log.entries(i, i + 1)];
    if (event?.type !== "prompt") break;
    // That one was the same already.
    if (event.again) continue;
    // Several can go together.
    if (asked.length > 0 && i !== first - 1) break;
    asked.unshift(event.content);
    first = i;
  }
  const isBegun = [...log.only(["update", "turn_end"], first, end)].some(
    (one) => one.type === "turn_end" || isWork(one),
  );
  if (asked.length > 0 && !isBegun) return asked.flat();
  return lastFailure(log)?.kind === "restarted" ? AFTER_RESTART : GO_ON;
}

/** Whether the agent has done nothing since that entry of the log, nor heard anything more. */
export const isUnanswered = (log: Log, since: number): boolean =>
  ![...log.entries(since)].some((event) => !RIGHTS.has(event.type) && (event.type !== "update" || isWork(event)));

/** What the person may do in Details meanwhile. */
const RIGHTS = new Set<SessionEvent["type"]>(["allow", "disallow"]);
const WORK = new Set(["agent_message_chunk", "agent_thought_chunk", "tool_call", "plan"]);
const isWork = (event: SessionEvent) => event.type === "update" && WORK.has(event.update.sessionUpdate);
