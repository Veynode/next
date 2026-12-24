import { type AuthMethod, methods, RequestError } from "@agentclientprotocol/sdk";
import type { Agent, AgentInfo, AgentSignIn, Params, StoreAgent } from "@veynode/protocol";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import { join } from "node:path";

import { wordsOf } from "../mcp/config";
import { find, isWindows } from "../programs";
import { type AddedAgent, AddedAgentStore } from "../store/added-agents";
import { removeFolder, tidyAway } from "../store/held";
import { replaceFile } from "../store/json-file";
import { agentInfo } from "./agent-info";
import { type AgentProgram, isInTerminal } from "./agents";
import type { AgentConnection, AgentHandlers } from "./connection";
import { AUTH_REQUIRED, failureOf } from "./failures";
import { install, runtimeFor, sizeOf } from "./install";
import { AgentRegistry } from "./registry";

/** Some take long the first time. */
const START_MS = 60_000;
/** For the person, in the browser. */
const SIGN_IN_MS = 15 * 60_000;
/** Beside the agents, none of which can have this name. */
const RUNTIME = ".bun";

const NOBODY: AgentHandlers = {
  onUpdate: () => {},
  onPermission: () => Promise.resolve({ outcome: { outcome: "cancelled" } }),
  onQuestion: () => Promise.resolve({ action: "cancel" }),
  onExit: () => {},
};

/** The command of a way to sign in that is one in a terminal. Undefined: the agent does it, in the browser. */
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

const quoted = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;

/** A file that runs this command with these variables and then ends the shell, and the line that runs it. */
export function signInFile(env: Record<string, string | undefined>, command: string[], windows = isWindows) {
  const variables = Object.entries(env);
  if (!windows)
    return {
      name: "sign-in.sh",
      text: `exec env ${[...variables.map(([name, value = ""]) => `${name}=${value}`), ...command].map(quoted).join(" ")}\n`,
      line: (file: string) => `sh ${quoted(file)}\r`,
    };
  const word = (text: string) => `'${text.replaceAll("'", "''")}'`;
  return {
    name: "sign-in.ps1",
    text: [
      ...variables.map(([name, value = ""]) => `Set-Item -LiteralPath ${word(`Env:${name}`)} -Value ${word(value)}`),
      `& ${command.map(word).join(" ")}`,
      "exit",
      "",
    ].join("\n"),
    // Read and not started: Windows runs no script until the person allows it.
    line: (file: string) => `Invoke-Expression (Get-Content -Raw -Encoding UTF8 -LiteralPath ${word(file)})\r`,
  };
}

/** All agents of this computer: those Veynode knows by itself, and those the person installed or added. */
export class KnownAgents {
  readonly #own: AgentProgram[];
  readonly #store: AddedAgentStore;
  readonly #registry: AgentRegistry;
  /** Has nothing else in it. */
  readonly #folder: string;
  readonly #programs = new Map<string, AgentProgram>();
  /** Those that are on their way, or are tried for the first time. */
  readonly #installing = new Map<string, Promise<unknown>>();
  readonly #ways = new Map<string, AuthMethod[]>();
  /** Ends the sign-in in the browser that somebody waits for. */
  readonly #signingIn = new Map<string, AbortController>();
  readonly #listeners = new Set<(stale?: string) => void>();

  /** `own`: those Veynode knows by itself. `home`: the folder with the node's data. */
  constructor(own: AgentProgram[], home: string, registry = new AgentRegistry()) {
    this.#own = own;
    this.#store = new AddedAgentStore(home);
    this.#registry = registry;
    this.#folder = join(home, "agents");
    for (const id of Object.keys(this.#store.all())) this.#programs.set(id, this.#programOf(id));
    this.#tidy();
  }

  /** One came or went. `stale`: the id of one that was removed or whose code was changed, so what runs of it is old. */
  onChange(listener: (stale?: string) => void): void {
    this.#listeners.add(listener);
  }

  /** Also one that is not installed, or not any more: its chats are still there. */
  find(id: string): AgentProgram | undefined {
    return this.#own.find((one) => one.id === id) ?? this.#programs.get(id);
  }

  /** Those a chat can be with. */
  installed(): Agent[] {
    return [...this.#own, ...this.#programs.values()].flatMap((program) => {
      if (program.installed?.() === false) return [];
      const { id, name } = program;
      return [{ id, name, inTerminal: isInTerminal(program), icon: this.#store.all()[id]?.icon }];
    });
  }

  /** Those Veynode knows by itself, which the registry here leaves out. `install`: the command that gets it. */
  builtIn(): { id: string; name: string; isHere: boolean; install: string | undefined }[] {
    return this.#own.map(({ id, name, installed, install: line }) => {
      return { id, name, isHere: installed?.() !== false, install: line };
    });
  }

  /** Those the person removed, with what their chats show of them. */
  removed(): Agent[] {
    return Object.entries(this.#store.all()).flatMap(([id, { gone, name, icon }]) =>
      gone ? [{ id, name, icon }] : [],
    );
  }

  /** `quick`: only which there are. None is started for that. */
  async list(quick = false): Promise<AgentInfo[]> {
    return await Promise.all([
      ...this.#own.map((program) => agentInfo(program, quick)),
      ...[...this.#programs.values()]
        .filter(({ installed }) => installed?.())
        .map((program) => this.#info(program, quick)),
    ]);
  }

  async #info(program: AgentProgram, quick: boolean): Promise<AgentInfo> {
    const { id } = program;
    // The person may have signed in since, in a terminal. What went wrong they hear in a chat.
    if (!quick && this.#store.all()[id]?.signedOut) await this.#look(id).catch(() => undefined);
    const now = this.#store.all()[id];
    return {
      ...(await agentInfo(program, quick)),
      icon: now?.icon,
      added: now && "version" in now.program ? "store" : "own",
      ...(now?.signedOut && { signedIn: false }),
    };
  }

  async store(): Promise<StoreAgent[]> {
    const listed = await this.#registry.all();
    return listed.map(({ id, name, icon, authors, version, license, website, repository, download }) => {
      const here = this.#here(id)?.program;
      // Some have an address after it.
      const names = authors.map((author) => author.replace(/\s*<.*>$/, ""));
      // An address is nobody's name.
      const by = names.filter((author) => !author.includes("@")).join(", ");
      const installed = here && "version" in here ? here.version : undefined;
      return {
        id,
        name,
        icon,
        by,
        version,
        license,
        website: website ?? repository,
        installed,
        canInstall: !!download,
      };
    });
  }

  async size(id: string): Promise<number | null> {
    const { download } = await this.#registry.get(id);
    return download ? await sizeOf(download) : null;
  }

  /** This one, or without an `id` any. */
  isInstalling(id?: string): boolean {
    return id === undefined ? this.#installing.size > 0 : this.#installing.has(id);
  }

  /** It is there when it is over, and has been started once. */
  async install(id: string): Promise<void> {
    await (this.#installing.get(id) ?? this.#during(id, this.#install(id)));
  }

  #during<T>(id: string, doing: Promise<T>): Promise<T> {
    const known = doing.finally(() => this.#installing.delete(id));
    this.#installing.set(id, known);
    return known;
  }

  async #install(id: string): Promise<void> {
    const { name, version, icon, download } = await this.#registry.get(id);
    if (!download) throw new Error(`${name} has nothing to install for this computer`);
    if (this.#here(id) === undefined) this.mustBeFree(name);
    const folder = join(this.#folder, id, version);
    const program = { version, ...(await install(folder, download)) };
    try {
      await this.#keep(id, { name, icon, program });
    } catch (error) {
      tidyAway(folder);
      throw error;
    }
  }

  /** Throws when a new one cannot have this name. */
  mustBeFree(name: string): void {
    const taken = this.installed().find((one) => one.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new Error(`There is already an agent called ${taken.name}`);
  }

  /** The command of one the person added. */
  commandOf(name: string): string | undefined {
    const program = this.#here(ownId(name))?.program;
    return program && "command" in program ? program.command : undefined;
  }

  /** Whether somebody is signed in to it. It fails when it does not start. */
  async add({ name, command, env }: Params<"agent/add">): Promise<boolean> {
    this.mustBeFree(name);
    const id = ownId(name);
    return await this.#during(id, this.#keep(id, { name, program: { command, env } }));
  }

  /** Starts one the person added once more, after its code was changed. */
  async again(name: string): Promise<boolean> {
    const id = ownId(name);
    const isSignedIn = await this.#look(id);
    this.#tell(id);
    return isSignedIn;
  }

  remove(id: string): void {
    const known = this.#here(id);
    if (!known) throw new Error("This agent is not here any more");
    this.#signingIn.get(id)?.abort();
    const { name, icon } = known;
    // Its command may have a secret in it.
    this.#store.set(id, { name, icon, program: { command: "", env: {} }, gone: true });
    // First: it ends in its chats, and Windows deletes no program that runs.
    this.#tell(id);
    try {
      tidyAway(join(this.#folder, id));
    } catch (error) {
      // `#tidy` does it at the next start.
      console.warn(`The files of ${name} cannot be deleted yet:`, error);
    }
  }

  async signIns(id: string): Promise<AgentSignIn[]> {
    const program = this.#added(id);
    const ways = await this.#with(program, START_MS, NOBODY, ({ signIns }) => Promise.resolve(signIns));
    this.#ways.set(id, ways);
    return ways.map((way) => ({
      id: way.id,
      name: way.name,
      detail: way.description ?? undefined,
      place: commandOf(way, []) ? "terminal" : "browser",
    }));
  }

  /**
   * The line that signs in, for a terminal. Null: the person is signed in, and did it in the browser. `onPage`: hears
   * the address of the page for that, when the agent says it.
   */
  async signIn(id: string, wayId: string, onPage: (url: string) => void): Promise<string | null> {
    const program = this.#added(id);
    if (!this.#ways.has(id)) await this.signIns(id);
    const way = this.#ways.get(id)?.find((one) => one.id === wayId);
    if (!way) throw new Error(`${program.name} has no such way to sign in`);
    const env = await program.env?.();
    const inTerminal = commandOf(way, program.command());
    if (inTerminal) {
      // In a file: a variable may be a secret, and the line stays readable.
      const { name, text, line } = signInFile({ ...env, ...inTerminal.env }, inTerminal.command);
      const file = join(this.#folder, id, name);
      replaceFile(file, text);
      return line(file);
    }
    this.#signingIn.get(id)?.abort();
    const stop = new AbortController();
    this.#signingIn.set(id, stop);
    try {
      const handlers = { ...NOBODY, onSignInPage: onPage };
      const ask = ({ agent }: AgentConnection) => agent.request(methods.agent.authenticate, { methodId: wayId });
      await this.#with(program, SIGN_IN_MS, handlers, ask, stop.signal);
      // Some say yes to anything.
      if (!(await this.#look(id))) throw new Error(`${program.name} still says that nobody is signed in`);
      return null;
    } finally {
      if (this.#signingIn.get(id) === stop) this.#signingIn.delete(id);
    }
  }

  close(): void {
    for (const stop of this.#signingIn.values()) stop.abort();
  }

  #here(id: string): AddedAgent | undefined {
    const known = this.#store.all()[id];
    return known?.gone ? undefined : known;
  }

  #added(id: string): AgentProgram {
    const program = this.#programs.get(id);
    if (!program || !this.#here(id)) throw new Error("This agent is not here any more");
    return program;
  }

  /** Always the same one for an id, which says what is so now: the chats have it. */
  #programOf(id: string): AgentProgram {
    const now = () => this.#store.all()[id]!;
    return this.#startedAs(id, now);
  }

  #startedAs(id: string, now: () => AddedAgent): AgentProgram {
    let runtime = "";
    const file = (path: string, version: string) => join(this.#folder, id, version, path);
    return {
      id,
      get name() {
        return now().name;
      },
      isAdded: true,
      signIn: "Sign in to it in Settings, Agents.",
      installed: () => !now().gone,
      onSignedOut: () => this.#mark(id, true),
      lastModel: () => now().model,
      keepModel: (model) => {
        const known = this.#here(id);
        if (known && known.model !== model) this.#store.set(id, { ...known, model });
      },
      version: async () => {
        const { program } = now();
        return "version" in program ? program.version : undefined;
      },
      env: async () => {
        const { program } = now();
        if ("kind" in program && program.kind === "script")
          runtime = await runtimeFor(join(this.#folder, RUNTIME), program.node);
        return program.env;
      },
      command: () => {
        const { program } = now();
        if ("command" in program) {
          const [first = "", ...rest] = wordsOf(program.command);
          return [find(first) ?? first, ...rest];
        }
        const path = file(program.file, program.version);
        if (program.kind === "program") return [path, ...program.args];
        // It starts in the chat's folder, whose bunfig.toml and .env are not for it.
        const isBun = runtime.startsWith(this.#folder);
        return [runtime, ...(isBun ? [`--config=${devNull}`, "--no-env-file"] : []), path, ...program.args];
      },
    };
  }

  /** Keeps it if it starts. Whether somebody is signed in to it. */
  async #keep(id: string, agent: AddedAgent): Promise<boolean> {
    const isSignedIn = await this.#try(this.#startedAs(id, () => agent));
    // An update changes nothing the person chose.
    this.#store.set(id, { ...agent, model: this.#here(id)?.model, signedOut: !isSignedIn });
    if (!this.#programs.has(id)) this.#programs.set(id, this.#programOf(id));
    this.#ways.delete(id);
    this.#tell();
    return isSignedIn;
  }

  async #look(id: string): Promise<boolean> {
    const isSignedIn = await this.#try(this.#added(id));
    this.#mark(id, !isSignedIn);
    return isSignedIn;
  }

  #mark(id: string, signedOut: boolean): void {
    const known = this.#here(id);
    if (known && !known.signedOut === signedOut) this.#store.set(id, { ...known, signedOut });
  }

  /** Starts it and begins a chat in an empty folder, which is where an agent says that nobody is signed in. */
  async #try(program: AgentProgram): Promise<boolean> {
    return await this.#with(program, START_MS, NOBODY, async ({ agent, capabilities, signIns }, cwd) => {
      try {
        const { sessionId } = await agent.request(methods.agent.session.new, { cwd, mcpServers: [] });
        const { delete: canDelete } = (capabilities.sessionCapabilities ?? {}) as { delete?: object | null };
        // Nobody is to find it among their chats.
        if (canDelete) await agent.request("session/delete", { sessionId }).catch(() => undefined);
        return true;
      } catch (error) {
        if (!(error instanceof RequestError)) throw error;
        // Some do not say it as ACP has it, but only that something went wrong.
        if (error.code === AUTH_REQUIRED || signIns.length > 0) return false;
        throw new Error(failureOf(error, program.name)?.words ?? error.message, { cause: error });
      }
    });
  }

  /** Something short with an agent that runs only for that. */
  async #with<T>(
    program: AgentProgram,
    ms: number,
    handlers: AgentHandlers,
    work: (connection: AgentConnection, cwd: string) => Promise<T>,
    stopped?: AbortSignal,
  ): Promise<T> {
    // Only now: see the session's `#start`.
    const { connectAgent } = await import("./connection");
    const cwd = mkdtempSync(join(tmpdir(), "veynode-agent-"));
    const process = new AbortController();
    const { promise: over, reject } = Promise.withResolvers<never>();
    const late = setTimeout(() => reject(new Error(`${program.name} does not answer`)), ms);
    stopped?.addEventListener("abort", () => reject(new Error(`The sign-in to ${program.name} was stopped`)));
    try {
      const connecting = connectAgent(program, cwd, process.signal, handlers);
      const working = connecting.then((connection) => work(connection, cwd));
      return await Promise.race([over, working]);
    } finally {
      clearTimeout(late);
      process.abort();
      // The agent has only just been told to end.
      void removeFolder(cwd).catch(() => {});
    }
  }

  #tell(stale?: string): void {
    for (const listener of this.#listeners) listener(stale);
  }

  /** Takes away the versions from before, which an agent may have run from until the node ended. */
  #tidy(): void {
    if (!existsSync(this.#folder)) return;
    const inside = readdirSync(this.#folder, { withFileTypes: true }).filter((one) => one.isDirectory());
    for (const { name: id } of inside) {
      const program = this.#here(id)?.program;
      const current = id === RUNTIME ? Bun.version : program && "version" in program ? program.version : undefined;
      for (const name of readdirSync(join(this.#folder, id)))
        if (name !== current) tidyAway(join(this.#folder, id, name));
    }
  }
}

/** None of the registry has one like it. */
const ownId = (name: string) => `own.${name.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, "-")}`;
