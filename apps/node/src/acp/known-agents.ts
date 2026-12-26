import { methods, RequestError } from "@agentclientprotocol/sdk";
import type { Agent, AgentInfo, AgentSignIn, Params, SignInPage, StoreAgent } from "@veynode/protocol";
import { existsSync, readdirSync, realpathSync } from "node:fs";
import { devNull } from "node:os";
import { basename, delimiter, dirname, join } from "node:path";

import { wordsOf } from "../mcp/config";
import { find, isWindows, withSearchPath } from "../programs";
import { secretsAmong } from "../mcp/plain-target";
import { type AddedAgent, AddedAgentStore } from "../store/added-agents";
import { tidyAway } from "../store/held";
import { replaceFile } from "../store/json-file";
import { agentInfo } from "./agent-info";
import { type AgentProgram, environment, installAgent, isInTerminal, isUpdating } from "./agents";
import type { AgentConnection } from "./connection";
import { AUTH_REQUIRED, failureOf } from "./failures";
import { install, runtimeFor, sizeOf } from "./install";
import { GoingSignIns } from "./going-sign-ins";
import { ownWays } from "./own-sign-in";
import { catchPages } from "./page-catcher";
import { AgentRegistry } from "./registry";
import { toPerson, type Way, waysOf } from "./sign-in-ways";
import { NOBODY, visit } from "./visit";

/** Some take long the first time. */
const START_MS = 60_000;
/** For the person, in the browser. */
const SIGN_IN_MS = 15 * 60_000;
/** For why it does not begin a chat. It says how to sign in without that too. */
const REFUSES_MS = 15_000;
/** Beside the agents, none of which can have this name. */
const RUNTIME = ".bun";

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
  #secrets: { agents: Record<string, AddedAgent>; all: string[] } | undefined;
  readonly #registry: AgentRegistry;
  /** Has nothing else in it. */
  readonly #folder: string;
  readonly #programs = new Map<string, AgentProgram>();
  /** Those that are on their way, or are tried for the first time. */
  readonly #installing = new Map<string, Promise<unknown>>();
  readonly #ways = new Map<string, Way[]>();
  /** Ends the sign-in in the browser that somebody waits for. */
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

  /** What is not to be told anywhere of what they are started with. It is asked for again and again. */
  get secrets(): readonly string[] {
    const agents = this.#store.all();
    if (this.#secrets?.agents !== agents) {
      const pairs = Object.values(agents).flatMap(({ program, keys }) => [program.env, keys ?? {}]);
      this.#secrets = { agents, all: pairs.flatMap(secretsAmong) };
    }
    return this.#secrets.all;
  }

  /** One came or went. `stale`: the id of one that was removed or whose code was changed, so what runs of it is old. */
  onChange(listener: (stale?: string) => void): void {
    this.#listeners.add(listener);
  }

  /** One of those Veynode knows by itself may be here now: a terminal has installed it. */
  lookAgain(): void {
    this.#tell();
  }

  /** Also one that is not installed, or not any more: its chats are still there. */
  find(id: string): AgentProgram | undefined {
    return this.#own.find((one) => one.id === id) ?? this.#programs.get(id);
  }

  /** Those a chat can be with. */
  /** The programs of those that are installed. */
  programs(): AgentProgram[] {
    return [...this.#own, ...this.#programs.values()].filter((program) => program.installed?.() !== false);
  }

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

  /** What would be lost with the node: one is installed, updated or signed in to. */
  get isAtWork(): boolean {
    return this.isInstalling() || isUpdating() || this.going.isGoing;
  }

  /** It is there when it is over. One of the registry has been started once then. */
  async install(id: string): Promise<void> {
    await (this.#installing.get(id) ?? this.#during(id, this.#install(id)));
  }

  #during<T>(id: string, doing: Promise<T>): Promise<T> {
    const known = doing.finally(() => this.#installing.delete(id));
    this.#installing.set(id, known);
    return known;
  }

  async #install(id: string): Promise<void> {
    const own = this.#own.find((one) => one.id === id);
    if (own) {
      await installAgent(own);
      return this.#tell();
    }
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
    const isIn = await this.#look(id);
    this.#tell(id);
    return isIn;
  }

  remove(id: string): void {
    const known = this.#here(id);
    if (!known) throw new Error("This agent is not here any more");
    this.going.stop(id);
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

  /** What the person is at in a browser. */
  readonly going = new GoingSignIns();

  async signIns(id: string): Promise<AgentSignIn[]> {
    const own = this.#own.find((one) => one.id === id);
    if (own) return ownWays(own);
    const program = this.#added(id);
    const ways = await visit(program, START_MS, NOBODY, async (connection, cwd) => {
      // What it refuses with may be all there is, such as: Run `agent login`.
      const words = await Promise.race([refusal(connection, cwd), Bun.sleep(REFUSES_MS)]);
      return waysOf(connection.signIns, words ?? "", program.command(), (name) => this.#programNamed(id, name));
    });
    this.#ways.set(id, ways);
    const { keys = {} } = this.#here(id) ?? {};
    return ways.map((way) => {
      const isUsed = way.variables?.some(({ name }) => name in keys);
      return { ...toPerson(way), ...(isUsed && { isUsed }) };
    });
  }

  /**
   * The line that signs in, for a terminal. Null: the person is signed in, and did it in the browser, or with `keys`.
   * `onPage`: hears the address of the page for that, and what the agent says of it, such as a code.
   */
  async signIn(
    id: string,
    wayId: string,
    onPage: (page: SignInPage) => void,
    keys: Record<string, string> = {},
    attempt = "",
  ): Promise<string | null> {
    const program = this.#added(id);
    if (!this.#ways.has(id)) await this.signIns(id);
    const way = this.#ways.get(id)?.find((one) => one.id === wayId);
    if (!way) throw new Error(`${program.name} has no such way to sign in`);
    // The person has turned to another way.
    if (way.place !== "browser") this.going.stop(id);
    if (way.place === "key") return await this.#signInWith(id, way, keys);
    if (way.command) {
      // In a file: a variable may be a secret, and the line stays readable.
      // The shell of the person has its own path, which may know more.
      const { PATH: _, ...own } = (await program.env?.()) ?? {};
      const { name, text, line } = signInFile({ ...own, ...way.command.env }, way.command.command);
      const file = join(this.#folder, id, name);
      replaceFile(file, text);
      return line(file);
    }
    await this.going.run(id, wayId, attempt, onPage, async ({ onPage: tell, signal }) => {
      const own: Record<string, string | undefined> = { ...environment(), ...(await program.env?.()) };
      signal.throwIfAborted();
      const catching = catchPages(own, (url) => tell({ url }));
      const caught = { ...program, name: program.name, env: async () => ({ ...own, ...catching.env }) };
      try {
        const handlers = { ...NOBODY, onSignInPage: tell };
        const ask = ({ agent }: AgentConnection) => agent.request(methods.agent.authenticate, { methodId: wayId });
        await visit(caught, SIGN_IN_MS, handlers, ask, signal);
        // Some say yes to anything.
        if (!(await this.#look(id))) throw new Error(`${program.name} still says that nobody is signed in`);
      } finally {
        catching.stop();
      }
    });
    // Those that run are still with the account from before.
    this.#tell(id);
    return null;
  }

  /** The agent has these from then on, each time it starts. They are kept only when it takes them. */
  async #signInWith(id: string, { variables = [], method }: Way, given: Record<string, string>): Promise<null> {
    const keys = Object.fromEntries(Object.entries(given).filter(([, value]) => value.trim() !== ""));
    const missing = variables.find(({ name, isOptional }) => !isOptional && !(name in keys));
    if (missing || Object.keys(keys).length === 0)
      throw new Error(`${missing?.label ?? missing?.name ?? "A key"} is missing`);
    const before = this.#here(id)!;
    this.#store.set(id, { ...before, keys: { ...before.keys, ...keys } });
    try {
      const program = this.#added(id);
      // Some take it only once they are told that it is this way.
      if (method)
        await visit(program, START_MS, NOBODY, ({ agent }) =>
          agent.request(methods.agent.authenticate, { methodId: method.id }),
        );
      if (!(await this.#look(id))) throw new Error(`${program.name} does not take it`);
    } catch (error) {
      const now = this.#here(id);
      if (now) this.#store.set(id, { ...now, keys: before.keys });
      throw error;
    }
    // Those that run have not got it.
    this.#tell(id);
    return null;
  }

  /** What starts a program that an agent names: itself, one it brought, or one of this computer. */
  #programNamed(id: string, name: string): string[] | undefined {
    const program = this.#here(id)?.program;
    if (program && "version" in program) {
      const root = join(this.#folder, id, program.version);
      const file = join(root, program.file);
      const start = this.#added(id).command();
      const brought = [join(root, "node_modules", ".bin", name), join(dirname(file), name)].find(existsSync);
      const isItself = calledAs(file) === name || (brought && realpathSync(brought) === realpathSync(file));
      if (isItself) return start.slice(0, start.length - program.args.length);
      if (brought) return [brought];
    }
    const found = find(name);
    return found ? [found] : undefined;
  }

  close(): void {
    this.going.close();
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
      get icon() {
        return now().icon;
      },
      isAdded: true,
      signIn: "Sign in to it in Settings, Agents.",
      installed: () => !now().gone,
      hasKey: () => now().keys !== undefined,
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
        const { program, keys } = now();
        if ("kind" in program && program.kind === "script")
          runtime = await runtimeFor(join(this.#folder, RUNTIME), program.node);
        if (!("version" in program)) return { ...program.env, ...keys };
        // Some start themselves once more by their name.
        const { PATH } = withSearchPath(process.env);
        const own = dirname(file(program.file, program.version));
        return { PATH: [PATH, own].join(delimiter), ...program.env, ...keys };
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
    const keys = this.#here(id)?.keys;
    const isIn = await this.#try(this.#startedAs(id, () => ({ keys, ...agent })));
    // An update changes nothing the person chose.
    const model = this.#here(id)?.model;
    this.#store.set(id, { ...agent, model, keys, signedOut: !isIn });
    if (!this.#programs.has(id)) this.#programs.set(id, this.#programOf(id));
    this.#ways.delete(id);
    this.#tell();
    return isIn;
  }

  async #look(id: string): Promise<boolean> {
    const isIn = await this.#try(this.#added(id));
    this.#mark(id, !isIn);
    return isIn;
  }

  #mark(id: string, signedOut: boolean): void {
    const known = this.#here(id);
    if (known && !known.signedOut === signedOut) this.#store.set(id, { ...known, signedOut });
  }

  /** Starts it and begins a chat in an empty folder, which is where an agent says that nobody is signed in. */
  async #try(program: AgentProgram): Promise<boolean> {
    return await visit(program, START_MS, NOBODY, async (connection, cwd) => {
      try {
        await beginChat(connection, cwd);
        return true;
      } catch (error) {
        if (!(error instanceof RequestError)) throw error;
        // Some do not say it as ACP has it, but only that something went wrong.
        if (error.code === AUTH_REQUIRED || connection.signIns.length > 0) return false;
        throw new Error(failureOf(error, program.name)?.words ?? error.message, { cause: error });
      }
    });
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

/** Begins a chat only to see whether it does. Nobody is to find it among their chats. */
async function beginChat({ agent, capabilities }: AgentConnection, cwd: string): Promise<void> {
  const { sessionId } = await agent.request(methods.agent.session.new, { cwd, mcpServers: [] });
  const { delete: canDelete } = (capabilities.sessionCapabilities ?? {}) as { delete?: object | null };
  if (canDelete) await agent.request("session/delete", { sessionId }).catch(() => undefined);
}

/** What it says when it is to begin a chat and nobody is signed in. Undefined: it begins one. */
async function refusal(connection: AgentConnection, cwd: string): Promise<string | undefined> {
  try {
    await beginChat(connection, cwd);
    return undefined;
  } catch (error) {
    if (!(error instanceof RequestError)) return undefined;
    const said = typeof error.data === "string" ? error.data : JSON.stringify(error.data ?? "");
    return `${error.message}\n${said}`;
  }
}

/** What a program is called without the system it is for: `pool` of `pool-darwin-arm64`. */
const calledAs = (file: string) =>
  basename(file)
    .replace(/\.exe$/i, "")
    .replace(/[-_](?:darwin|macos|linux|windows|win32)\b.*$/i, "");

/** None of the registry has one like it. */
const ownId = (name: string) => `own.${name.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, "-")}`;
