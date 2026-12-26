import type { AuthMethod } from "@agentclientprotocol/sdk";
import type { AgentSignIn } from "@veynode/protocol";

import { wordsOf } from "../mcp/config";

/**
 * How one signs in to an agent nobody here knows: what it says over ACP, and what it only says in words. No agent has a
 * line of its own here.
 */

type Variable = NonNullable<AgentSignIn["variables"]>[number];

/** Not in ACP any more, but agents have it: the client gives them these. */
type WithVariables = AuthMethod & {
  type: "env_var";
  vars?: { name: string; label?: string | null; secret?: boolean; optional?: boolean }[];
};
const asksVariables = (method: AuthMethod): method is WithVariables => (method as { type?: string }).type === "env_var";

/** The command of a way that is one in a terminal. Undefined: the agent does it. `start`: what starts the agent. */
export function commandOf(
  method: AuthMethod,
  start: string[],
): { command: string[]; env: Record<string, string> } | undefined {
  if ("type" in method && method.type === "terminal")
    return { command: [...start, ...(method.args ?? [])], env: method.env ?? {} };
  // As it was before it was in ACP.
  const {
    command,
    args = [],
    env = {},
  } = (method._meta?.["terminal-auth"] ?? {}) as {
    command?: string;
    args?: string[];
    env?: Record<string, string>;
  };
  return command === undefined ? undefined : { command: [command, ...args], env };
}

const KEY = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_(?:KEY|TOKEN)\b/g;
/** The variables for a key that a text names. */
const keysIn = (text: string): string[] => [...new Set(text.match(KEY) ?? [])];

const SIGNS_IN = /^(?:log-?in|sign-?in|auth|configure|setup)$/;
/** The command that a text tells to sign in with, which it has between backticks: `Run \`kilo auth login\``. */
export function commandIn(text: string): string[] | undefined {
  for (const [, said = ""] of text.matchAll(/`([\w./@ =-]+)`/g)) {
    const words = wordsOf(said);
    if (words.slice(1).some((word) => SIGNS_IN.test(word))) return words;
  }
  return undefined;
}

/** `method`: the agent hears of it. `command`: it is this in a terminal. */
export type Way = AgentSignIn & { method?: AuthMethod; command?: { command: string[]; env: Record<string, string> } };

/** Beside those of an agent. */
const [TERMINAL, KEYS] = ["veynode.terminal", "veynode.key"];
const isAboutKey = ({ id, name }: AuthMethod) => /\bapi[ _-]?key\b/i.test(name) || /api[_-]key$/i.test(id);

const known = (name: string): Variable => ({ name });

type Find = (name: string) => string[] | undefined;

/** The command that a text names, as it is started here. */
function beginOf(text: string, find: Find) {
  const [program, ...args] = commandIn(text) ?? [];
  const begin = program === undefined ? undefined : find(program);
  return begin && { said: [program, ...args].join(" "), command: { command: [...begin, ...args], env: {} } };
}

function wayOf(method: AuthMethod, start: string[], find: Find): Way {
  const { id, name } = method;
  const detail = method.description ?? undefined;
  const way = { id, name, detail, method };
  if (asksVariables(method)) {
    const variables = (method.vars ?? []).map(({ name, label, secret, optional }) => ({
      name,
      label: label ?? undefined,
      ...(secret === false && { isPlain: true as const }),
      ...(optional && { isOptional: true as const }),
    }));
    return { ...way, place: "key", variables };
  }
  // Some do nothing themselves but say what to run.
  const command = commandOf(method, start) ?? beginOf(detail ?? "", find)?.command;
  if (command) return { ...way, place: "terminal", command };
  if (!isAboutKey(method)) return { ...way, place: "browser" };
  // It takes the key from its variables, and says only in words which one, or as good as says it.
  const named = keysIn(detail ?? "");
  const variables = (named.length > 0 ? named.slice(0, 1) : [id.toUpperCase().replaceAll(/[^A-Z0-9]+/g, "_")]).map(
    known,
  );
  return { ...way, place: "key", variables };
}

const sameKeys = (a: Way, b: Way) =>
  a.variables?.length === b.variables?.length &&
  a.variables?.every(({ name }, i) => name === b.variables?.[i]?.name) === true;

/**
 * `words`: with which it refused to begin a chat. `find`: what starts a program that a text names, if it is there. An
 * agent that says no way over ACP, or only one it cannot go here, often says one in words.
 */
export function waysOf(methods: AuthMethod[], words: string, start: string[], find: Find): Way[] {
  const said = methods.map((method) => wayOf(method, start, find));
  // Some say the same twice, for older clients. Two regions of a service may well take one variable.
  const ways = said.filter(
    (way) =>
      way.place !== "key" ||
      asksVariables(way.method!) ||
      !said.some((other) => other !== way && asksVariables(other.method!) && sameKeys(way, other)),
  );
  const text = [words, ...methods.map(({ description }) => description ?? "")].join("\n");
  if (!ways.some(({ place }) => place === "terminal")) {
    const begin = beginOf(text, find);
    if (begin)
      ways.push({
        ...{ id: TERMINAL, name: "Use a terminal", detail: begin.said, place: "terminal" },
        command: begin.command,
      });
  }
  if (!ways.some(({ place }) => place === "key")) {
    const keys = keysIn(text);
    // Without a name the person writes that too.
    if (keys.length > 0 || ways.length === 0)
      ways.push({ id: KEYS, name: "Use an API key", place: "key", variables: keys.slice(0, 1).map(known) });
  }
  return ways.toSorted((a, b) => rankOf(a, find) - rankOf(b, find));
}

const EASE = { browser: 0, terminal: 1, key: 2 };
/** The easiest comes first. One that only speaks of a command that is not here, or of a variable, does nothing. */
function rankOf({ place, detail = "" }: Way, find: Find): number {
  if (place !== "browser") return EASE[place];
  const program = commandIn(detail)?.[0];
  const isWords = (program !== undefined && !find(program)) || /environment variable/i.test(detail);
  return isWords ? 3 : 0;
}

export const toPerson = ({ id, name, detail, place, variables }: Way): AgentSignIn => ({
  ...{ id, name, detail, place },
  ...(variables && { variables }),
});
