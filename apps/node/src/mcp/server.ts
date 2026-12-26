import type { CallToolResult, Client, StreamableHTTPClientTransport, Tool } from "@modelcontextprotocol/client";
import type { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type {
  AppCsp,
  AppEntry,
  AppResult,
  AppView,
  FileApp,
  McpServerConfig,
  McpServerInfo,
  ServerVersion,
} from "@veynode/protocol";
import { homedir } from "node:os";

import { version } from "../../package.json";
import { endTree, isWindows, withSearchPath } from "../programs";
import { wordsOf } from "./config";
import { FILE_APPS, filesOf } from "./file-apps";
import { iconOf } from "./logo";
import { ASK_NPM, packageOf, versionOf } from "./npx";
import type { SignIn } from "./sign-in";

/** What Veynode says it can show. Without this a server offers no Apps. */
const UI = "io.modelcontextprotocol/ui";
const APP_HTML = "text/html;profile=mcp-app";
/** A first start may have to download the server. */
const CONNECT_MS = 60_000;
/** How long one has to end by itself, which is less than the SDK gives it. */
const END_MS = 1500;
/** A page shows a letter instead of the logo then. */
const LOGO_MS = 6000;
/** A tool may work for long. The agent, or the person, ends it before this. */
const CALL_MS = 30 * 60_000;

export type CallOptions = {
  signal?: AbortSignal;
  onProgress?: (progress: { progress: number; total?: number | undefined; message?: string | undefined }) => void;
};

export type McpServerOptions = {
  /** See `KeptServer`. */
  id?: string | undefined;
  /** One of Veynode's own Apps. */
  isOwn?: boolean;
  /** It ends when nothing was asked of it for so long, and nobody holds it. */
  idleMs?: number | undefined;
  switchedOff?: boolean | undefined;
  shared?: boolean | undefined;
  /** What the person can open of it by themselves, as it was known last, and what keeps it when it is another. */
  entries?: AppEntry[] | undefined;
  /** And with a file. */
  opens?: FileApp[] | undefined;
  keepEntries?: ((known: { entries: AppEntry[]; opens: FileApp[] }) => void) | undefined;
  /** The same of its own icon. Null: it has none. */
  logo?: string | null | undefined;
  keepLogo?: ((logo: string | null) => void) | undefined;
  /** For one with an address. */
  signIn?: SignIn | undefined;
};

/** One MCP server, for all sessions. It starts when it is first needed, and again after it was lost. */
export class McpServer {
  readonly name: string;
  readonly id: string | undefined;
  readonly config: McpServerConfig;
  readonly signIn: SignIn | undefined;
  readonly #isOwn: boolean;
  readonly #idleMs: number | undefined;
  readonly #onChange: () => void;
  #client: Promise<Client> | undefined;
  /** Ends the connection of `#client`, also while it is being made. */
  #end: (() => Promise<void>) | undefined;
  #status: McpServerInfo["status"] = "off";
  #error: string | undefined;
  #closed = false;
  #switchedOff: boolean;
  #shared: boolean;
  #entries: AppEntry[];
  #opens: FileApp[];
  readonly #keepEntries: McpServerOptions["keepEntries"];
  #logo: string | null | undefined;
  readonly #keepLogo: McpServerOptions["keepLogo"];
  /** What is asked of it now. */
  #asked = 0;
  #idle: Timer | undefined;
  /** Those it may keep something for, such as a browser it has open. */
  readonly #holders = new Set<object>();

  constructor(name: string, config: McpServerConfig, onChange: () => void, options: McpServerOptions = {}) {
    this.name = name;
    this.id = options.id;
    this.config = config;
    this.#onChange = onChange;
    this.signIn = options.signIn;
    this.#isOwn = options.isOwn ?? false;
    this.#idleMs = options.idleMs;
    this.#switchedOff = options.switchedOff ?? false;
    this.#shared = options.shared ?? false;
    this.#entries = options.entries ?? [];
    this.#opens = options.opens ?? [];
    this.#keepEntries = options.keepEntries;
    this.#logo = options.logo;
    this.#keepLogo = options.keepLogo;
  }

  get info(): McpServerInfo {
    return {
      name: this.name,
      id: this.id ?? null,
      target: "url" in this.config ? this.config.url : this.config.command,
      pairs: Object.keys("url" in this.config ? this.config.headers : this.config.env),
      status: this.#status,
      error: this.#error,
      ...(this.#switchedOff && { switchedOff: true }),
      ...(this.#shared && { shared: true }),
      ...(this.#entries.length > 0 && { entries: this.#entries }),
      ...(this.#opens.length > 0 && { opens: this.#opens }),
      ...(this.signIn?.needsClient && { needsClient: this.signIn.back }),
    };
  }

  version = (): Promise<ServerVersion> => versionOf(this.config, environment());

  get isOn(): boolean {
    return !this.#switchedOff;
  }

  /** Whether the agents on the person's other computers may use it. */
  share(on: boolean): void {
    this.#shared = on;
    this.#onChange();
  }

  /** Off, it runs for nobody. */
  async switch(on: boolean): Promise<void> {
    this.#switchedOff = !on;
    if (on) this.#onChange();
    else await this.rest();
  }

  /** It is not to rest until `letGo`. */
  hold(holder: object): void {
    this.#holders.add(holder);
    clearTimeout(this.#idle);
  }

  letGo(holder: object): void {
    if (this.#holders.delete(holder)) this.#restLater();
  }

  client(): Promise<Client> {
    if (this.#closed) return Promise.reject(new Error(`${this.name} was removed`));
    if (this.#switchedOff) return Promise.reject(new Error(`${this.name} is switched off in Veynode's Settings`));
    if (this.#client) return this.#client;
    const connecting = this.#connect();
    this.#client = connecting;
    this.#show("connecting");
    connecting.then(
      () => this.#client === connecting && this.#show("ready"),
      (error: unknown) => {
        if (this.#client !== connecting) return;
        this.#client = undefined;
        if (this.signIn?.isNeeded) this.#show("sign_in");
        else this.#show("failed", error instanceof Error ? error.message : String(error));
      },
    );
    return connecting;
  }

  /** Its tools as they are now. */
  tools = async (): Promise<Tool[]> => {
    const [tools, icons] = await this.use(async (client) => [await toolsOf(client), client.getServerVersion()?.icons]);
    const logo = await iconOf(icons);
    if (logo !== this.#logo) {
      this.#logo = logo;
      this.#keepLogo?.(logo);
    }
    const entries = tools
      .filter(isEntry)
      .map((tool) => ({ tool: tool.name, title: titleOf(tool), alone: mayBeAlone(tool) }));
    const opens = tools.flatMap(opensOf);
    if (!Bun.deepEquals([entries, opens], [this.#entries, this.#opens])) {
      this.#entries = entries;
      this.#opens = opens;
      this.#keepEntries?.({ entries, opens });
      this.#onChange();
    }
    return tools;
  };

  /** The same for the person. What a program prints as it fails is long: its row in Settings, at `where`, has it. */
  async toolsToOpen(where: string): Promise<Tool[]> {
    try {
      return await this.tools();
    } catch (error) {
      if (this.#status === "failed")
        throw new Error(`${this.name} does not start. ${where}, says why`, { cause: error });
      if (this.#status === "sign_in") throw new Error(`${this.name} needs you to sign in: ${where}`, { cause: error });
      throw error;
    }
  }

  /** Its own icon, or null. A program that never said is asked now. */
  async logo(): Promise<string | null> {
    const mayAsk = "command" in this.config && this.isOn && (this.#status === "off" || this.#status === "connecting");
    if (this.#logo === undefined && mayAsk)
      await Promise.race([this.tools().catch(() => undefined), Bun.sleep(LOGO_MS)]);
    return this.#logo ?? null;
  }

  call = (name: string, args: Record<string, unknown>, options: CallOptions = {}): Promise<CallToolResult> =>
    this.use((client) =>
      client.callTool(
        { name, arguments: args },
        {
          timeout: CALL_MS,
          ...(options.signal && { signal: options.signal }),
          ...(options.onProgress && { onprogress: options.onProgress }),
        },
      ),
    );

  /** The page behind a `ui://` address. */
  read = (uri: string): Promise<AppResult> => this.use((client) => client.readResource({ uri }));

  view = (uri: string): Promise<AppView> => this.use((client) => viewIn(client, uri));

  /** Everything that is asked of it goes through here, so that it does not rest meanwhile. */
  async use<T>(work: (client: Client) => Promise<T>): Promise<T> {
    this.#asked++;
    clearTimeout(this.#idle);
    try {
      return await work(await this.client());
    } catch (error) {
      if (!this.signIn?.isNeeded) throw error;
      // It let us in before, and does not any more.
      if (this.#client) await this.rest().then(() => this.#show("sign_in"));
      throw new Error(`${this.name} needs the person to sign in: Veynode's Settings, MCP servers`, { cause: error });
    } finally {
      this.#asked--;
      this.#restLater();
    }
  }

  /** The time until it rests begins again. */
  stay(): void {
    this.#restLater();
  }

  #restLater(): void {
    clearTimeout(this.#idle);
    if (this.#idleMs === undefined || this.#asked > 0 || this.#holders.size > 0 || !this.#client) return;
    this.#idle = setTimeout(() => void this.rest(), this.#idleMs).unref();
  }

  /** Ends the connection, also with a server that has yet to answer. The next one who needs it makes another. */
  async rest(): Promise<void> {
    const client = this.#client;
    this.#client = undefined;
    this.#show("off");
    await this.#end?.();
    // While connecting there may be a second process, to find out what the server speaks. It has ended after this.
    await client?.catch(() => undefined);
  }

  /** For good. */
  async close(): Promise<void> {
    this.#closed = true;
    clearTimeout(this.#idle);
    await this.rest();
  }

  async #connect(): Promise<Client> {
    // It may let everybody in by now.
    if (this.signIn) this.signIn.isNeeded = false;
    const stop = new AbortController();
    this.#end = () => Promise.resolve(stop.abort());
    // Not before: it is a third of what an idle node takes, and most have no server.
    const { Client } = await import("@modelcontextprotocol/client");
    const transport = await transportTo(this.config, this.signIn);
    stop.signal.throwIfAborted();
    const client = new Client(
      { name: "veynode", title: "Veynode", version },
      {
        capabilities: {
          extensions: { [UI]: { mimeTypes: [APP_HTML] }, ...FILE_APPS },
        },
        // Most servers still speak an older revision than the agents do. This one speaks both. To find out, a second
        // process is started: not for ours, which is known.
        versionNegotiation: { mode: this.#isOwn ? "legacy" : "auto" },
      },
    );
    this.#end = async () => {
      const pid = "pid" in transport ? transport.pid : null;
      // One that does not end by itself is killed by the SDK, and on Windows that is only the `cmd` around it.
      const late = isWindows && pid !== null ? setTimeout(() => endTree(pid), END_MS) : undefined;
      await transport.close().catch(() => undefined);
      clearTimeout(late);
      // A process the server started may still hold its output open: then nothing says that it is gone.
      stop.abort();
    };
    let words = "";
    if ("stderr" in transport)
      transport.stderr?.on("data", (chunk: Buffer) => (words = (words + String(chunk)).slice(-1000)));
    try {
      await client.connect(transport, { timeout: CONNECT_MS, signal: stop.signal });
    } catch (error) {
      await client.close().catch(() => undefined);
      throw words.trim() ? new Error(words.trim(), { cause: error }) : error;
    }
    client.onclose = () => {
      void this.#client?.then((current) => {
        if (current !== client) return;
        this.#client = undefined;
        this.#show("off");
      });
    };
    return client;
  }

  #show(status: McpServerInfo["status"], error?: string): void {
    this.#status = status;
    this.#error = error;
    this.#onChange();
  }
}

const toolsOf = async (client: Client): Promise<Tool[]> =>
  client.getServerCapabilities()?.tools ? (await client.listTools()).tools : [];

async function viewIn(client: Client, uri: string): Promise<AppView> {
  const { contents } = await client.readResource({ uri });
  const page = contents.find(({ mimeType }) => mimeType?.replace(/\s/g, "") === APP_HTML);
  if (!page) throw new Error(`${uri} is not an App's page`);
  const html = "text" in page ? page.text : Buffer.from(page.blob, "base64").toString();
  const listed = async () =>
    client.getServerCapabilities()?.resources
      ? (await client.listResources().catch(() => undefined))?.resources.find((resource) => resource.uri === uri)
      : undefined;
  const ui = record((page._meta ?? (await listed())?._meta)?.ui);
  const permissions = record(ui.permissions);
  return {
    html,
    ...(ui.csp !== undefined && { csp: record(ui.csp) as AppCsp }),
    ...(permissions.clipboardWrite !== undefined && { mayCopy: true }),
    ...(permissions.microphone !== undefined && { wantsMicrophone: true }),
  };
}

async function transportTo(
  config: McpServerConfig,
  signIn: SignIn | undefined,
): Promise<StdioClientTransport | StreamableHTTPClientTransport> {
  if ("url" in config) {
    const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/client");
    return new StreamableHTTPClientTransport(new URL(config.url), {
      requestInit: { headers: config.headers },
      ...(signIn && { authProvider: signIn }),
    });
  }
  const { StdioClientTransport } = await import("@modelcontextprotocol/client/stdio");
  const [command = "", ...args] = wordsOf(config.command);
  const env = { ...environment(), ...(packageOf(config.command)?.isLatest && ASK_NPM), ...config.env };
  return new StdioClientTransport({ command, args, cwd: homedir(), env, stderr: "pipe" });
}

/** The person's own, as a terminal has it. */
const environment = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(withSearchPath(process.env)).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** The address of the page a tool brings. */
export function viewOf({ _meta }: Tool): string | undefined {
  // The second is how servers wrote it before the spec was done.
  const uri = record(_meta?.ui).resourceUri ?? _meta?.["ui/resourceUri"];
  return typeof uri === "string" && uri.startsWith("ui://") ? uri : undefined;
}

/** The files its App opens. */
export const opensOf = (tool: Tool): FileApp[] =>
  viewOf(tool)
    ? filesOf(tool).map(({ title, extensions }) => ({ tool: tool.name, title: title ?? titleOf(tool), extensions }))
    : [];

/** Whether a tool is for the agent, or for the Apps of its server. Both, when it does not say. */
export function isFor(who: "model" | "app", tool: Tool): boolean {
  // Only the person opens a file, whatever else it says.
  if (who === "model" && opensOf(tool).length > 0) return false;
  const { visibility } = record(tool._meta?.ui);
  return !Array.isArray(visibility) || visibility.includes(who);
}

/**
 * Where the person may open its App by themselves: only where the server says so, as MCP Apps has it. `thread` is for a
 * place in a conversation, `global` for one outside. Both are called with nothing.
 */
function placesOf(tool: Tool): unknown[] {
  const { entrypoints } = record(tool._meta?.ui);
  if (!viewOf(tool) || !Array.isArray(entrypoints) || tool.inputSchema.required?.length) return [];
  return entrypoints.map((entry) => record(entry).type).filter((type) => type === "thread" || type === "global");
}
const mayBeAlone = (tool: Tool): boolean => placesOf(tool).includes("global");
/** A chat takes both. */
export const isEntry = (tool: Tool): boolean => placesOf(tool).length > 0;

export const titleOf = (tool: Tool): string =>
  tool.title ?? tool.annotations?.title ?? tool.name.replace(/[_-]+/g, " ");
