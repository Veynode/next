import type { Tool } from "@modelcontextprotocol/client";
import type { McpServerConfig, McpServerInfo, OwnApp, Params } from "@veynode/protocol";

import type { ConfigStore } from "../store/config";
import type { KeptServer, McpConfigStore } from "./config";
import { McpServer } from "./server";
import { logoOf } from "./logo";
import { backPage, SignIn } from "./sign-in";

/** The name of the server that is part of the node: see veynode.ts. */
export const VEYNODE = "veynode";

/** An open Git page asks every 25 seconds. Its server keeps nothing that the next one would miss. */
const OWN_IDLE_MS = 2 * 60_000;
/** Every agent that starts asks each server for its tools, and uses few of them. A program takes some 100 MB. */
const IDLE_MS = 5 * 60_000;

/** How the server of each App that comes with Veynode is started: a program and its arguments. */
export type OwnPrograms = Record<OwnApp, string[]>;

/** `begun`: the one before it, if there was one, does not count any more. `over`: it came to nothing. */
type SignInStep = "begun" | "done" | "over";

/** The MCP servers of this computer: those the person added, and behind `own` those of Veynode's own Apps. */
export class McpServers {
  /** Where a browser comes back to from a sign-in. The web app's service worker leaves what is under /api alone. */
  static readonly SIGNED_IN = "/api/signed-in";
  /** The node's. Known once it listens. */
  port = 0;
  readonly #store: McpConfigStore;
  readonly #config: Pick<ConfigStore, "get">;
  readonly #programs: OwnPrograms;
  readonly #servers = new Map<string, McpServer>();
  readonly #own = new Map<OwnApp, McpServer>();
  readonly #logos = new Map<string, Promise<string | null>>();
  readonly #listeners = new Set<(which: "status" | "servers") => void>();
  #onSignIn: (name: string, step: SignInStep) => void = () => {};

  constructor(store: McpConfigStore, config: Pick<ConfigStore, "get">, programs: OwnPrograms) {
    this.#store = store;
    this.#config = config;
    this.#programs = programs;
    for (const [name, config] of Object.entries(store.all())) this.#servers.set(name, this.#make(name, config));
  }

  /** Asks those whose Apps were kept by a Veynode before 0.2.0-beta.6: it did not say which are of use without a chat. */
  start(): void {
    for (const { name, info } of this.on())
      if (info.entries?.some(({ alone }) => alone === undefined)) this.#look(name);
  }

  /** `servers`: one came or went. `status`: only what is known of them changed. */
  onChange(listener: (which: "status" | "servers") => void): void {
    this.#listeners.add(listener);
  }

  /** How it goes with the person's sign-ins, wherever they began them. */
  onSignIn(listener: (name: string, step: SignInStep) => void): void {
    this.#onSignIn = listener;
  }

  all(): McpServer[] {
    return [...this.#servers.values()];
  }

  /** Those an agent gets. */
  on(): McpServer[] {
    return this.all().filter(({ isOn }) => isOn);
  }

  list(): McpServerInfo[] {
    return this.all().map(({ info }) => info);
  }

  get(name: string): McpServer {
    const server = this.#servers.get(name);
    if (!server) throw new Error(`There is no MCP server called ${name} any more`);
    return server;
  }

  /** The server of an App that comes with Veynode. No agent gets it, and it is in no list. */
  own(app: OwnApp): McpServer {
    if (!this.#config.get()[app]) throw new Error("This App is switched off in Settings, MCP servers");
    const known = this.#own.get(app);
    if (known) return known;
    const command = this.#programs[app].map((word) => JSON.stringify(word)).join(" ");
    // In the compiled program, `execPath` is this program; the variable makes it run the script it is given. No server
    // the person adds can have a name with a colon, so none is on the same origin.
    const server = new McpServer(`veynode:${app}`, { command, env: { BUN_BE_BUN: "1" } }, () => undefined, {
      isOwn: true,
      idleMs: OWN_IDLE_MS,
    });
    this.#own.set(app, server);
    return server;
  }

  /** It was switched off: its program ends. */
  endOwn(app: OwnApp): void {
    void this.#own.get(app)?.close();
    this.#own.delete(app);
  }

  /** Throws when a new server cannot have this name. */
  mustBeFree(name: string): void {
    if (name.toLowerCase() === VEYNODE) throw new Error("Veynode's own server has this name. Choose another");
    if (this.#servers.has(name)) throw new Error(`There is already a server called ${name}`);
  }

  add(name: string, config: McpServerConfig): void {
    this.mustBeFree(name);
    const kept: KeptServer = { ...config, id: crypto.randomUUID() };
    this.#store.set(name, kept);
    this.#servers.set(name, this.#make(name, kept));
    this.#tell("servers");
    // So that the person sees at once whether it works.
    this.#look(name);
  }

  /** Whether it is switched on stays. Its sign-in, and what the person allows its Apps, do while it is the same one. */
  edit({ name, config }: Params<"server/edit">): void {
    const before = this.get(name);
    const { id, switchedOff, shared, signIn } = this.#store.all()[name] ?? {};
    const had = "url" in before.config ? before.config.headers : before.config.env;
    const filled = (pairs: Record<string, string | null>) =>
      Object.fromEntries(
        Object.entries(pairs).map(([key, value]) => {
          const now = value ?? (Object.hasOwn(had, key) ? had[key] : undefined);
          if (now === undefined) throw new Error(`${key} has no value yet. Write one`);
          return [key, now];
        }),
      );
    const next: McpServerConfig =
      "url" in config
        ? { url: config.url, headers: filled(config.headers) }
        : { command: config.command, env: filled(config.env) };
    const isSameService = "url" in next && "url" in before.config && next.url === before.config.url;
    const isSameProgram = "command" in next && "command" in before.config && next.command === before.config.command;
    const kept: KeptServer = {
      ...next,
      id: isSameService || isSameProgram ? id : crypto.randomUUID(),
      switchedOff,
      // The person opened that one to their other computers, and not what is here now.
      ...((isSameService || isSameProgram) && { shared }),
      ...(isSameService && { signIn }),
    };
    this.#store.set(name, kept);
    this.#servers.set(name, this.#make(name, kept));
    void before.close();
    this.#onSignIn(name, "over");
    this.#tell("servers");
    if (!switchedOff) this.#look(name);
  }

  remove(name: string): void {
    const server = this.get(name);
    this.#store.set(name, null);
    this.#servers.delete(name);
    void server.close();
    this.#onSignIn(name, "over");
    this.#tell("servers");
  }

  async connect(name: string): Promise<void> {
    await this.get(name).rest();
    this.#look(name);
  }

  /**
   * Starts it anew, for the agent that changed its code, or the person who wants its newest version. What it has now, or
   * why it does not work.
   */
  async restart(name: string): Promise<Tool[]> {
    const server = this.get(name);
    await server.rest();
    const tools = await server.tools();
    // Agents that were told that it does not work, or of other tools.
    this.#tell("servers");
    return tools;
  }

  switch(name: string, on: boolean): void {
    const server = this.get(name);
    this.#store.change(name, { switchedOff: on ? undefined : true });
    void server.switch(on);
    this.#tell("servers");
    if (on) this.#look(name);
  }

  /** Opens it to the agents on the person's other computers, or closes it. Only the person does. `id`: of the one they mean. */
  share(name: string, on: boolean, id?: string | null): void {
    const server = this.get(name);
    if (id !== undefined && id !== (server.id ?? null))
      throw new Error(`${name} is another server now than the one this was meant for`);
    this.#store.change(name, { shared: on || undefined });
    server.share(on);
  }

  /** The page to sign in on, or null when the person has to give a client first: `needsClient` says so too. */
  async signIn({ name, client }: Params<"server/sign_in">): Promise<string | null> {
    const { signIn } = this.get(name);
    if (!signIn) throw new Error("This server has a key of its own. Remove it, and add it again without that");
    const page = await signIn.begin(client);
    if (page !== null) this.#onSignIn(name, "begun");
    this.#tell("status");
    return page;
  }

  /**
   * Its own, or else the one of the service behind its address. That is asked once for each address, until the node ends.
   * One that was not found is looked for again.
   */
  async logo(name: string): Promise<string | null> {
    const server = this.get(name);
    const { config } = server;
    const own = await server.logo();
    if (own || !("url" in config)) return own;
    const { url } = config;
    const asked = this.#logos.get(url) ?? logoOf(url);
    this.#logos.set(url, asked);
    const logo = await asked;
    if (!logo) this.#logos.delete(url);
    return logo;
  }

  /** The person's browser is back from a sign-in. Anyone could send one here, so only the one that was begun counts. */
  async signedIn(said: URLSearchParams): Promise<Response> {
    const server = this.all().find(({ signIn }) => signIn?.hasBegun(said.get("state")));
    const again = "Go back to Veynode and press Sign in again.";
    if (!server?.signIn) return backPage("This sign-in is over", again, 400);
    try {
      await server.signIn.finish(said);
    } catch (error) {
      console.warn(`The sign-in to ${server.name} failed:`, error);
      this.#onSignIn(server.name, "over");
      return backPage(`Not signed in to ${server.name}`, again, 400);
    }
    this.#onSignIn(server.name, "done");
    // The agents that run were told that it does not work.
    void this.connect(server.name).then(() => this.#tell("servers"));
    return backPage(`Signed in to ${server.name}`, "You can close this and go back to Veynode.");
  }

  close(): Promise<unknown> {
    return Promise.all([...this.all(), ...this.#own.values()].map((server) => server.close()));
  }

  #look(name: string): void {
    // What went wrong is in its status.
    this.get(name)
      .tools()
      .catch(() => undefined);
  }

  #make(name: string, config: KeptServer): McpServer {
    const isRemote = "url" in config;
    // The person has a key, and with it no need to sign in.
    const hasKey = isRemote && Object.keys(config.headers).some((header) => header.toLowerCase() === "authorization");
    return new McpServer(name, config, () => this.#tell("status"), {
      id: config.id,
      switchedOff: config.switchedOff,
      shared: config.shared,
      entries: config.entries,
      opens: config.opens,
      keepEntries: (known) => this.#store.change(name, known),
      logo: config.logo,
      keepLogo: (logo) => this.#store.change(name, { logo }),
      ...(isRemote ? {} : { idleMs: IDLE_MS }),
      ...(isRemote && !hasKey && { signIn: this.#signInTo(name, config.url) }),
    });
  }

  #signInTo(name: string, url: string): SignIn {
    return new SignIn(url, {
      // By this name: the MCP spec has it so, and services that know their apps' addresses allow it.
      back: () => `http://localhost:${this.port}${McpServers.SIGNED_IN}`,
      kept: () => this.#store.all()[name]?.signIn ?? {},
      keep: (signIn) => this.#store.change(name, { signIn }),
    });
  }

  #tell(which: "status" | "servers"): void {
    for (const listener of this.#listeners) listener(which);
  }
}
