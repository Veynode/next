import { minimumClaudeCodeVersion } from "@agentclientprotocol/claude-agent-acp/package.json";
import type { ClientContext } from "@agentclientprotocol/sdk";
import type { Agent, ContextReport } from "@veynode/protocol";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { devNull, homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  answerOf,
  besideCode,
  find,
  isInstalled,
  isWindows,
  outsideBy,
  quoted,
  shell,
  withSearchPath,
} from "../programs";
import { antigravityQuota } from "./antigravity-quota";
import type { Bridge } from "./bridge";
import { type ClaudeContext, readClaudeContext } from "./claude-context";
import { claudeElsewhere, claudeSessions, type Elsewhere } from "./claude-elsewhere";
import { claudeSdk, type Published } from "./claude-sdk";
import { codexElsewhere } from "./codex-elsewhere";
import { canShare, codexSocket, placeLine } from "./codex-server";

/** A session as its agent knows it, and the model it is set to. */
export type SessionToRead = { sessionId: string; cwd: string; model: string | boolean | undefined };

/** How an agent is started: a program that speaks ACP on its standard input and output. */
export type AgentProgram = Agent & {
  command: () => string[];
  /** Of its pointer when it uses the computer, from its mark. */
  color?: string;
  /** The agent's own program, for a terminal. */
  cli?: string;
  /** Read at each start: the person may have installed what it names. It takes a while when something has to come first. */
  env?: () => Promise<Record<string, string | undefined>>;
  /** How to sign in, in a terminal. */
  signIn: string;
  /**
   * What its own program is given for that. `away`: by whoever is not at this computer, where a page that leads back to
   * it cannot be opened. `unseen`: it does without a terminal, says the address of its page, and takes a code as a line.
   */
  signInWith?: { here: string; away?: string; unseen?: true };
  /** Whether the person gave it a key here. */
  hasKey?: () => boolean;
  /** What its own program is given to update itself. */
  updateWith?: string;
  /** What installs it for this account, as its maker's own page has it. It needs nothing that may not be there, as npm. */
  install?: string;
  /** The agent's own program, where `command` is an adapter of it. */
  own?: () => string | undefined;
  /**
   * What asks its own program whether somebody is signed in, and what it says when nobody is.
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
  /** The person got it, from the Marketplace or as a program of their own. */
  isAdded?: true;
  /** It did not answer in a chat, as nobody is signed in. */
  onSignedOut?: () => void;
  /** The model the person chose last. An agent of Veynode's own keeps that itself. */
  lastModel?: () => string | undefined;
  keepModel?: (model: string) => void;
  /** Whether this computer has it. Without this it always does. */
  installed?: () => boolean;
  /** What it can do and does not say over ACP. */
  bridge?: Bridge;
  /**
   * The `_meta` of a session for one small question beside the chats, such as for a title: with a small model and nothing
   * of what makes a coding agent. Without it the agent is asked as it is, with the least thought.
   */
  small?: Record<string, unknown>;
  /** How another program has a session of it. Without it nobody follows what is said there. */
  elsewhere?: (sessionId: string, cwd: string) => Promise<Elsewhere | undefined>;
  /**
   * The folder with all its sessions: something changes in there when one goes on. Not for one that keeps their files
   * open, as Codex does: macOS tells of a change once they are closed.
   */
  keepsIn?: () => string;
  /**
   * For one whose sessions several programs can be at work in at once: tells when the person wants Veynode to be one of
   * them. The agents that start after that are.
   */
  share?: (isWanted: () => boolean) => void;
  /** Whether that is so now. */
  isShared?: () => boolean;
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
  const said = await answerOf([path, "--version"], withSearchPath(process.env), VERSION_MS);
  // One that breaks may name the version of something else.
  return said?.code === 0 ? VERSION.exec(said.text)?.[0] : undefined;
}

/**
 * An adapter of ours: a script in its own package. The build makes one file of it and all it needs, beside our
 * code. The agent itself is the person's own: the package brings one too, which is large and which Veynode neither
 * ships nor starts. `variable` names the agent's program for the adapter. `more`: what its one file does not have in it.
 */
const adapter = (
  locate: () => string,
  cli: string,
  variable: string,
  more?: (beside: string) => Promise<Record<string, string>>,
) => {
  const adapters = besideCode("adapters");
  const own = () => process.env[variable] ?? find(cli) ?? undefined;
  return {
    cli,
    own,
    command: () => [
      process.execPath,
      // It starts in the chat's folder, where Bun would run what a bunfig.toml says and read the .env.
      `--config=${devNull}`,
      "--no-env-file",
      // Nor would it ask before it gets from npm what a script does not find.
      "--no-install",
      isInstalled
        ? join(adapters, `${cli}.js`)
        : // Both packages have their program beside their main file.
          join(dirname(realpathSync(fileURLToPath(locate()))), "index.js"),
    ],
    // `execPath` is then this program, and the variable makes it run the script it is given. The build has the script
    // delete it, or each program of Bun's that the agent starts would take itself for Bun.
    env: async () => ({
      ...(isInstalled && { BUN_BE_BUN: "1", ...(await more?.(adapters)) }),
      ...outsideBy(variable, own()),
    }),
    version: async () => {
      const path = own();
      return path && versionOf(path);
    },
    installed: () => own() !== undefined,
  };
};

export const isTooOld = ({ oldest }: AgentProgram, version: string | undefined): boolean =>
  oldest !== undefined && version !== undefined && Bun.semver.order(version, oldest) < 0;

/** Throws what keeps an agent from working here, in words for the person. */
export async function checkAgent(program: AgentProgram): Promise<void> {
  const { name, installed, oldest, version } = program;
  if (installed?.() === false) throw new Error(`${name} is not installed on this computer. Install it first.`);
  const has = oldest && (await version?.());
  if (isTooOld(program, has))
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

/**
 * What is typed to start it there. On Windows with its ending: see `installer`. The shell of the person may not look
 * where Veynode has found it: then with its path.
 */
export function lineOf(cli: string, found = find(cli), windows = isWindows): string {
  if (!found || found === Bun.which(cli)) return windows ? basename(found ?? cli) : cli;
  // PowerShell takes a word in quotes for a text.
  return `${windows ? "& " : ""}${quoted(found, windows)}`;
}

export const isInTerminal = ({ cli }: AgentProgram): boolean => cli !== undefined && find(cli) !== null;

/** What is typed to sign in to it there. Undefined: nobody knows, or its program is not found there. */
export function signInLineOf(program: AgentProgram, isAway = false): string | undefined {
  const { cli, signInWith } = program;
  if (!cli || !signInWith || !isInTerminal(program)) return undefined;
  return `${lineOf(cli)} ${(isAway && signInWith.away) || signInWith.here}`;
}

/** The command with which it updates itself. Undefined: nobody knows, or its program is not here. */
export function updateOf({ cli, own, updateWith }: AgentProgram): string[] | undefined {
  const path = own?.() ?? (cli && find(cli));
  return path && updateWith ? [path, updateWith] : undefined;
}

const UPDATE_MS = 10 * 60_000;
/** It gets the whole program, which may be 200 MB, over any line. */
const INSTALL_MS = 20 * 60_000;
/** Of what it printed: the end, which says why. */
const MOST_WORDS = 300;
const lastWords = (text: string): string => {
  const words = Bun.stripANSI(text).trim().slice(-MOST_WORDS);
  return words && `: ${words}`;
};
const updating = new Map<string, Promise<void>>();

export const isUpdating = (): boolean => updating.size > 0;

/** Has it update itself. Whoever asks meanwhile waits for the same. */
export function updateAgent(program: AgentProgram): Promise<void> {
  const { id } = program;
  const now = updating.get(id) ?? update(program).finally(() => updating.delete(id));
  updating.set(id, now);
  return now;
}

async function update(program: AgentProgram): Promise<void> {
  const { name, version } = program;
  const command = updateOf(program);
  if (!command) throw new Error(`Nobody knows here how to update ${name}`);
  const said = await answerOf(command, environment(), UPDATE_MS);
  if (!said) throw new Error(`${name} could not be updated: it did not come to an end`);
  // One of a package manager may only say what to run instead.
  if (said.code === 0 && !isTooOld(program, await version?.())) return;
  throw new Error(`${name} could not be updated${lastWords(said.text)}`);
}

/** What runs a line of `install` where nobody sees it. Without its bar of progress Windows gets a file far sooner. */
const unseen = (line: string): string[] =>
  isWindows
    ? [
        ...[find("pwsh") ?? find("powershell") ?? "powershell.exe", "-NoProfile", "-NonInteractive", "-Command"],
        `$ProgressPreference = 'SilentlyContinue'; ${line}`,
      ]
    : ["/bin/sh", "-c", line];

/** Runs what its maker has to install it, where nobody could answer a question. */
export async function installAgent({ name, install, installed }: AgentProgram): Promise<void> {
  if (install === undefined) throw new Error(`Nobody knows here how to install ${name}`);
  // They write into the files of the person's shell where the program is, unless the path has that already: so the path
  // is without the places that only Veynode looks in. A service may not be told which shell it is.
  const own = { PATH: process.env.PATH, ...(!isWindows && { SHELL: shell() }) };
  const env = { ...environment(), ...own, CODEX_NON_INTERACTIVE: "1" };
  const said = await answerOf(unseen(install), env, INSTALL_MS);
  // Of `curl … | sh` nobody hears that the first has failed.
  if (installed?.() !== false) return;
  if (!said) throw new Error(`${name} could not be installed: it did not come to an end`);
  throw new Error(`${name} could not be installed${lastWords(said.text)}`);
}

const agyVersion = () => versionOf(find("agy") ?? "agy");

/**
 * The line for the terminals here: those of Windows run PowerShell. There a program of npm has to be called with its
 * `.cmd`: without that it is a script, and Windows runs none until the person allows it.
 */
const installer = (unix: string, windows: string) => (isWindows ? windows : unix);

/** Codex, with a way to its background server. `line`: the command of codex-line.ts, and the file that is to say it. */
function sharedCodex(line: { file: string; command: string[] } | undefined) {
  const own = adapter(() => import.meta.resolve("@agentclientprotocol/codex-acp"), "codex", "CODEX_PATH");
  if (!line || !canShare) return own;
  let isWanted = () => false;
  return {
    ...own,
    share: (wanted: () => boolean) => void (isWanted = wanted),
    isShared: () => isWanted() && existsSync(codexSocket()),
    env: async () => {
      const [env, codex] = [await own.env(), own.own()];
      return isWanted() && codex ? { ...env, CODEX_PATH: placeLine(line.file, line.command, codex) } : env;
    },
  };
}

/** `root`: Veynode's folder. `line`: see `sharedCodex`. */
export const agentsIn = (root: string, line?: { file: string; command: string[] }): AgentProgram[] => [
  {
    id: "claude",
    name: "Claude Code",
    color: "#d97757",
    ...adapter(
      () => import.meta.resolve("@agentclientprotocol/claude-agent-acp"),
      "claude",
      "CLAUDE_CODE_EXECUTABLE",
      async (beside) => {
        const wanted = (await Bun.file(join(beside, "claude-sdk.json")).json()) as Published;
        return { VEYNODE_CLAUDE_SDK: await claudeSdk(join(root, "claude-agent-sdk"), wanted) };
      },
    ),
    oldest: minimumClaudeCodeVersion,
    signIn: "Run `claude` in a terminal and sign in.",
    signInWith: { here: "auth login", unseen: true },
    updateWith: "update",
    install: installer("curl -fsSL https://claude.ai/install.sh | bash", "irm https://claude.ai/install.ps1 | iex"),
    signInStatus: { args: ["auth", "status"], signedOut: /"loggedIn":\s*false/ },
    small: {
      claudeCode: {
        options: {
          model: "haiku",
          tools: [],
          systemPrompt: "You answer one short question.",
          persistSession: false,
          strictMcpConfig: true,
          // The person's settings may say how to sign in. Their hooks are for their work: one may ring a bell.
          settingSources: ["user"],
          settings: { disableAllHooks: true },
          env: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" },
        },
      },
    },
    readContext: readClaudeContext,
    elsewhere: claudeElsewhere,
    keepsIn: claudeSessions,
  },
  {
    id: "codex",
    name: "Codex",
    color: "#7a9dff",
    ...sharedCodex(line),
    signIn: "Run `codex login` in a terminal.",
    signInWith: { here: "login", away: "login --device-auth", unseen: true },
    updateWith: "update",
    install: installer(
      "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
      "irm https://chatgpt.com/codex/install.ps1 | iex",
    ),
    signInStatus: { args: ["login", "status"], signedOut: /not logged in/i, needed: codexUsesOpenAi },
    elsewhere: (sessionId) => codexElsewhere(sessionId),
  },
  {
    // It speaks ACP itself.
    id: "opencode",
    name: "OpenCode",
    cli: "opencode",
    command: () => [find("opencode") ?? "opencode", "acp"],
    // Without a sign-in it still has models, so whether there is one says nothing.
    signIn: "Choose a model of a provider you are signed in to, or run `opencode auth login` in a terminal.",
    signInWith: { here: "auth login" },
    updateWith: "upgrade",
    install: installer("curl -fsSL https://opencode.ai/v2/install | bash", "npm.cmd install -g opencode-ai"),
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
    signInWith: { here: "login", away: "login --no-browser", unseen: true },
    signInStatus: { args: ["login", "--status"], signedOut: /not signed in/i },
    install: installer(
      "curl -fsSL https://antigravity.google/cli/install.sh | bash",
      "irm https://antigravity.google/cli/install.ps1 | iex",
    ),
    version: agyVersion,
    bridge: { quota: antigravityQuota({ path: () => find("agy"), version: agyVersion, env: environment }) },
    installed: () => find("agy") !== null,
  },
];

/**
 * Marks of the Claude Code session this node may itself have been started from. An agent that sees
 * them takes itself for a part of that session.
 */
const PARENT_SESSION = /^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|SSE_PORT|CHILD_SESSION)|CLAUDE_AGENT_SDK.*)$/;

/** What an agent's own program has as its environment. */
export const environment = (): Record<string, string | undefined> => ({
  // What a package manager installed may be a script, which looks for its own runtime on the path.
  ...withSearchPath(Object.fromEntries(Object.entries(process.env).filter(([name]) => !PARENT_SESSION.test(name)))),
});
