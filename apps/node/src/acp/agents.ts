import { minimumClaudeCodeVersion } from "@agentclientprotocol/claude-agent-acp/package.json";
import type { ClientContext } from "@agentclientprotocol/sdk";
import type { Agent, ContextReport } from "@veynode/protocol";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { devNull, homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { answerOf, find, PATH } from "../programs";
import { type ClaudeContext, readClaudeContext } from "./claude-context";

/** A session as its agent knows it, and the model it is set to. */
export type SessionToRead = { sessionId: string; cwd: string; model: string | boolean | undefined };

/** How an agent is started: a program that speaks ACP on its standard input and output. */
export type AgentProgram = Agent & {
  command: () => string[];
  /** Of its pointer when it uses the computer, from its mark. */
  color?: string;
  /** The agent's own program, for a terminal. */
  cli?: string;
  /** Read at each start: the person may have installed what it names. */
  env?: () => Record<string, string | undefined>;
  /** How to sign in, in a terminal. */
  signIn: string;
  /**
   * What asks it whether somebody is signed in, behind its command, and what it says when nobody is.
   * `needed`: whether it does not work without. Default: it does not.
   */
  signInStatus?: { args: string[]; signedOut: RegExp; needed?: () => boolean };
  version?: () => Promise<string | undefined>;
  /** The version it has to have at least. */
  oldest?: string;
  /**
   * For an agent that names no mode in which it asks for nothing: Veynode adds one, and says yes for the person. The
   * agent is in this mode of its own meanwhile.
   */
  bypassIn?: string;
  /** Whether this computer has it. Without this it always does. */
  installed?: () => boolean;
  /** What is in a session's context. */
  readContext?: (
    agent: ClientContext,
    session: SessionToRead,
    reports: Map<string, ClaudeContext>,
  ) => Promise<ContextReport>;
};

const VERSION = /\d+\.\d+\.\d+[\w.-]*/;
/** An agent waits for this before it starts. */
const VERSION_MS = 3000;

/** The version a program says it is. */
async function versionOf(path: string): Promise<string | undefined> {
  const said = await answerOf([path, "--version"], { ...process.env, PATH }, VERSION_MS);
  // One that breaks may name the version of something else.
  return said?.code === 0 ? VERSION.exec(said.text)?.[0] : undefined;
}

/**
 * An adapter of ours: a script in its own package. The build makes one file of it and all it needs, beside the compiled
 * program. The agent itself is the person's own: the package brings one too, which is large and which Veynode neither
 * ships nor starts. `variable` names the agent's program for the adapter.
 */
const adapter = (locate: () => string, cli: string, variable: string) => {
  const compiled = Bun.isStandaloneExecutable;
  const own = () => process.env[variable] ?? find(cli) ?? undefined;
  return {
    cli,
    command: () => [
      process.execPath,
      // It starts in the chat's folder, where Bun would run what a bunfig.toml says and read the .env.
      `--config=${devNull}`,
      "--no-env-file",
      compiled
        ? join(dirname(process.execPath), "adapters", `${cli}.js`)
        : // Both packages have their program beside their main file.
          join(dirname(realpathSync(fileURLToPath(locate()))), "index.js"),
    ],
    // `execPath` is then this program, and the variable makes it run the script it is given. The build has the script
    // delete it, or each program of Bun's that the agent starts would take itself for Bun.
    env: () => ({ ...(compiled && { BUN_BE_BUN: "1" }), [variable]: own() }),
    version: async () => {
      const path = own();
      return path && versionOf(path);
    },
    installed: () => own() !== undefined,
  };
};

/** Throws what keeps an agent from working here, in words for the person. */
export async function checkAgent({ name, installed, oldest, version }: AgentProgram): Promise<void> {
  if (installed?.() === false) throw new Error(`${name} is not installed on this computer. Install it first.`);
  const has = oldest && (await version?.());
  if (has && Bun.semver.order(has, oldest) < 0)
    throw new Error(`${name} ${has} is too old for Veynode. Update it to ${oldest} or newer.`);
}

type CodexConfig = {
  profile?: string;
  model_provider?: string;
  profiles?: Record<string, { model_provider?: string }>;
};

/** Codex can be set to another provider, or a model on this computer. It asks for no sign-in then, but says there is none. */
export function codexUsesOpenAi(): boolean {
  const path = join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "config.toml");
  if (!existsSync(path)) return true;
  try {
    const { profile = "", profiles, model_provider } = Bun.TOML.parse(readFileSync(path, "utf8")) as CodexConfig;
    return (profiles?.[profile]?.model_provider ?? model_provider ?? "openai") === "openai";
  } catch {
    return false;
  }
}

export const isInTerminal = ({ cli }: AgentProgram): boolean => cli !== undefined && find(cli) !== null;

export const agents: AgentProgram[] = [
  {
    id: "claude",
    name: "Claude Code",
    color: "#d97757",
    ...adapter(() => import.meta.resolve("@agentclientprotocol/claude-agent-acp"), "claude", "CLAUDE_CODE_EXECUTABLE"),
    oldest: minimumClaudeCodeVersion,
    signIn: "Run `claude` in a terminal and sign in.",
    // `--cli`: the adapter passes the rest on to the Claude Code it uses.
    signInStatus: { args: ["--cli", "auth", "status"], signedOut: /"loggedIn":\s*false/ },
    readContext: readClaudeContext,
  },
  {
    id: "codex",
    name: "Codex",
    color: "#7a9dff",
    ...adapter(() => import.meta.resolve("@agentclientprotocol/codex-acp"), "codex", "CODEX_PATH"),
    signIn: "Run `codex login` in a terminal.",
    // `cli`: as above, for Codex.
    signInStatus: { args: ["cli", "login", "status"], signedOut: /not logged in/i, needed: codexUsesOpenAi },
  },
  {
    // It speaks ACP itself.
    id: "opencode",
    name: "OpenCode",
    cli: "opencode",
    command: () => [find("opencode") ?? "opencode", "acp"],
    // Without a sign-in it still has models, so whether there is one says nothing.
    signIn: "Choose a model of a provider you are signed in to, or run `opencode auth login` in a terminal.",
    version: async () => versionOf(find("opencode") ?? "opencode"),
    installed: () => find("opencode") !== null,
  },
  {
    // It speaks ACP itself.
    id: "antigravity",
    name: "Antigravity",
    color: "#4fbb6b",
    cli: "agy",
    command: () => [find("agy") ?? "agy", "acp"],
    bypassIn: "auto",
    signIn: "Run `agy login` in a terminal.",
    version: async () => versionOf(find("agy") ?? "agy"),
    installed: () => find("agy") !== null,
  },
];

/**
 * Marks of the Claude Code session this node may itself have been started from. An agent that sees
 * them takes itself for a part of that session.
 */
const PARENT_SESSION = /^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|SSE_PORT|CHILD_SESSION)|CLAUDE_AGENT_SDK.*)$/;

/** What an agent's process has as its environment. */
export const environmentOf = (program: AgentProgram): Record<string, string | undefined> => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !PARENT_SESSION.test(name))),
  // What a package manager installed may be a script, which looks for its own runtime there.
  PATH,
  ...program.env?.(),
});
