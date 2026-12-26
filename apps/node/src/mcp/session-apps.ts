import type { SessionUpdate, ToolCallUpdate } from "@agentclientprotocol/sdk";
import type { CallToolResult, Tool } from "@modelcontextprotocol/client";
import {
  type Allowed,
  type AppCall,
  type AppNote,
  type AppResult,
  type AppView,
  type BenchTab,
  type ContentBlock,
  opensFile,
  OWN_APPS,
  type OwnApp,
  type Params,
  type PermissionOption,
  type SessionEntry,
  type SessionEvent,
  serverKey,
  serverOfKey,
} from "@veynode/protocol";
import { beginning } from "@veynode/protocol/printed";
import { basename } from "node:path";

import { type Allowances, idOfTool, isOfServer } from "./allowances";
import { inputFor, isFileOf, mustOpen, readFor } from "./file-apps";
import type { RunTool } from "./offer";
import type { OtherComputer } from "./other-computer";
import { isEntry, isFor, opensOf, titleOf, viewOf } from "./server";
import { type AppServer, ServerElsewhere } from "./server-elsewhere";
import type { McpServers } from "./servers";

/** What the Apps of a session need of it. */
export type AppsSession = {
  id: string;
  /** The person's other computers, as they are now. */
  others: () => OtherComputer[];
  /** Where Veynode's own Apps work. They are told, and cannot choose another. */
  where: { folder: string; alone: boolean };
  /** Where a file is that may be read here, without links. */
  fileAt: (path: string) => Promise<string>;
  /** What its log has of these types. */
  events: (...types: SessionEvent["type"][]) => Iterable<SessionEvent>;
  log: (entry: SessionEntry) => void;
  /** Asks the person in the conversation: the option they chose, or undefined when nobody answered until `signal`. */
  ask: (toolCall: ToolCallUpdate, options: PermissionOption[], signal: AbortSignal) => Promise<string | undefined>;
  /** A page goes with the session it is in, so that an old conversation shows what it showed. */
  keepView: (view: AppView) => string;
  readView: (id: string) => AppView;
  onNotes: (notes: AppNote[]) => void;
  /** The agent does something in this App, which it has brought before. */
  onUse: (appId: string) => void;
  /** What the person allows in it without a question. */
  allowances: Allowances;
  /** What the person calls it: "this chat". */
  name: string;
};

/** `said`: in the App's own words. `did`: what it had done since the agent last heard. `server`: its key. */
type Note = { title: string; server: string; said: string | null; did: string[] };

const ALWAYS = "always";
const DECLINED = "The person did not allow this";
const optionsFor = (session: string): PermissionOption[] => [
  { optionId: "once", name: "Allow", kind: "allow_once" },
  { optionId: ALWAYS, name: `Always in ${session}`, kind: "allow_always" },
  { optionId: "no", name: "Decline", kind: "reject_once" },
];
/** What the log has of each text that an App sent or got, and what the agent is told of each call. */
const TOLD = 4000;
const MOST_TOLD = 20;
/** No word is as long: it is a file, in letters. */
const LONGEST_WORD = 1000;
/** What a toast has room for. */
const LONGEST_REASON = 200;

type How = Pick<Params<"app/call">, "pressed" | "unasked" | "starting">;

/** The Apps in one session: those the agent's calls bring, and what they ask for. */
export class SessionApps {
  readonly #servers: McpServers;
  readonly #session: AppsSession;
  readonly #notes = new Map<string, Note>();
  /** Those the person did something in. The agent may have heard of it: that is no reason to take it back. */
  readonly #pressed = new Set<string>();
  /** Those with a tab. */
  #tabs = new Set<string>();
  /** Tools of an App that the person declined: it may ask for them again only when they press something in it. */
  readonly #declined = new Set<string>();
  /** The one call of each App's tool that the person is asked about. */
  readonly #asked = new Map<string, { appId: string; args: string; run: Promise<AppResult>; gone: AbortController }>();

  /** The servers on other computers that were needed here, for the agent and for the person. */
  readonly #elsewhere = new Map<string, ServerElsewhere>();
  /** Ends what the agent has under way on these. */
  #stop = new AbortController();

  /** What the agent's calls bring to Apps that show already. */
  readonly #coming = new Map<string, Promise<CallToolResult | null>>();

  constructor(servers: McpServers, session: AppsSession) {
    this.#servers = servers;
    this.#session = session;
  }

  get notes(): AppNote[] {
    return [...this.#notes].map(([appId, { title, server }]) => ({ appId, title, server }));
  }

  /**
   * A server on another computer, for the agent to use with `run`. That computer refuses what the person has not opened
   * to agents.
   */
  forAgent(of: string, name: string): ServerElsewhere {
    return this.#serverOn(of, name, "agent");
  }

  /** The person has stopped the agent. A server of this computer hears it from the agent itself. */
  stopElsewhere(): void {
    this.#stop.abort(new Error("The person has stopped this"));
    this.#stop = new AbortController();
  }

  /** The agent's work is over for now, and nothing there has to stay awake for it. */
  restElsewhere(): void {
    for (const server of this.#elsewhere.values()) server.rest();
  }

  /** The agent calls a tool. If it brings an App, that shows while the tool still works. */
  readonly run: RunTool = async (server, name, args, { signal, toolCallId, params, notify }) => {
    // Of now: they may stop it before it gets to the call.
    const stops = server.of === undefined ? [] : [this.#stop.signal];
    const tool = (await server.tools()).find((one) => one.name === name);
    if (!tool || !isFor("model", tool)) return failed(`There is no tool called ${name}`);
    server.hold(this);
    const progressToken = (params?._meta as { progressToken?: string | number } | undefined)?.progressToken;
    const signals = [...(signal ? [signal] : []), ...stops];
    const calling = server.call(name, args, {
      ...(signals.length > 0 && { signal: AbortSignal.any(signals) }),
      ...(progressToken !== undefined &&
        notify && {
          onProgress: (progress) =>
            void notify("notifications/progress", { progressToken, ...progress }).catch(() => {}),
        }),
    });
    const uri = viewOf(tool);
    if (uri) {
      const id = crypto.randomUUID();
      const call = {
        id,
        // Without one it would be the person's.
        toolCallId: toolCallId ?? id,
        server: serverKey(server.name, server.of),
        tool: name,
        title: titleOf(tool),
        input: args,
      };
      void this.#show(call, server.view(uri), calling);
    } else if (!tool.annotations?.readOnlyHint) {
      const app = this.#broughtBy(server);
      if (app) this.#session.onUse(app.id);
    }
    return calling;
  };

  /**
   * The person opens one by themselves, or a file with it. Its id, once there is something to show: until then nothing is
   * in the chat.
   */
  async open({
    server: name,
    of,
    tool: toolName,
    file: path,
  }: {
    server: string;
    of?: string | undefined;
    tool: string;
    file?: string | undefined;
  }): Promise<string> {
    if (of !== undefined && path !== undefined) throw new Error("An App on another computer cannot open this file");
    const key = serverKey(name, of);
    const server = this.#serverOf(key);
    const file = path === undefined ? undefined : await this.#session.fileAt(path);
    if (file !== undefined) await mustOpen(file);
    const tools = await (server instanceof ServerElsewhere
      ? server.tools()
      : this.#servers.get(name).toolsToOpen("Settings, MCP servers"));
    const tool = tools.find((one) => one.name === toolName);
    const uri = tool && viewOf(tool);
    const isThere = tool && (path === undefined ? isEntry(tool) : opensOf(tool).some((one) => opensFile(one, path)));
    if (!uri || !isThere) throw new Error(`${name} does not have this App any more`);
    const input = path === undefined ? {} : inputFor(path);
    const [page, result] = await Promise.all([server.view(uri), server.call(toolName, input)]);
    if (result.isError) throw new Error(beginning(textOf(result), LONGEST_REASON));
    const id = crypto.randomUUID();
    const view = this.#session.keepView(page);
    const title = path === undefined ? titleOf(tool) : basename(path);
    const app = { id, server: key, tool: toolName, title, input, view, ...(file !== undefined && { file }) };
    // The agent is not told: to look at something is not to talk about it.
    this.#session.log({ type: "app", app });
    this.#session.log({ type: "app_result", appId: id, result });
    return id;
  }

  /** Whether this one shows the same file, in the same App. */
  isAgain(appId: string, before: string): boolean {
    const [now, then] = [this.#find(appId), this.#find(before)];
    return now?.file !== undefined && now.file === then?.file && now.server === then.server && now.tool === then.tool;
  }

  /** One comes from another session, with what its tool had to show and what an agent is to know of it. */
  take(appId: string, from: SessionApps): void {
    const app = from.#app(appId);
    const shown = resultIn(from.#session.events("app_result"), appId);
    if (!shown) throw new Error(`${app.title} is still being opened`);
    // It was here before.
    if (!resultIn(this.#session.events("app_result"), appId)) {
      const view = this.#session.keepView(from.#session.readView(app.view));
      this.#session.log({ type: "app", app: { ...app, toolCallId: undefined, view } });
      this.#session.log({ type: "app_result", appId, result: shown.result });
    }
    if (from.#pressed.has(appId)) this.#pressed.add(appId);
    const note = from.#notes.get(appId);
    if (!note) return;
    from.#notes.delete(appId);
    this.#notes.set(appId, note);
    from.#session.onNotes(from.notes);
    this.#session.onNotes(this.notes);
  }

  /** The node was started again: what their tools still had to show does not come any more. */
  endComing(): void {
    const without = new Set<string>();
    for (const event of this.#session.events("app", "app_result"))
      if (event.type === "app") without.add(event.app.id);
      else if (event.type === "app_result") without.delete(event.appId);
    for (const appId of without) this.#session.log({ type: "app_result", appId, result: null });
  }

  /** The agent has ended, and with it what a server kept for it. */
  agentEnded(): void {
    this.stopElsewhere();
    for (const server of this.#servers.all()) server.letGo(this);
    for (const server of this.#elsewhere.values()) server.letGo();
  }

  /** `server`: its `serverKey`. */
  async view(appId: string): Promise<{ server: string; view: AppView }> {
    if (isOwn(appId)) {
      const own = this.#servers.own(appId);
      const uri = (await own.tools()).map(viewOf).find((one) => one !== undefined);
      if (!uri) throw new Error("This App has no page");
      return { server: own.name, view: await own.view(uri) };
    }
    const { server, view } = this.#app(appId);
    return { server, view: this.#session.readView(view) };
  }

  /** Whether the server is still there that this was allowed for, and not only one of its name. */
  isThere({ about, id, server = "" }: Allowed): boolean {
    const { name, of } = serverOfKey(server);
    if (about === "app" && of !== undefined) {
      if (!this.#session.others().some((one) => one.id === of)) return false;
      const { id: now } = this.#serverOn(of, name, "person");
      // Not before it was asked something.
      return now === undefined || isOfServer(id, { name, of, id: now });
    }
    return about !== "app" || this.#servers.all().some((server) => isOfServer(id, server));
  }

  /** An App ends with its tab, and what it asked the person goes with it. One in the conversation itself has none. */
  keep(tabs: BenchTab[]): void {
    const before = this.#tabs;
    this.#tabs = new Set(tabs.flatMap((tab) => (tab.kind === "app" ? [tab.appId] : [])));
    for (const { appId, gone } of [...this.#asked.values()])
      if (before.has(appId) && !this.#tabs.has(appId)) gone.abort();
  }

  tab(appId: string): { title: string; server: string } {
    const { title, server } = this.#app(appId);
    return { title, server };
  }

  /** An App calls a tool of its server. `how`: see `app/call` in the protocol. */
  async call(appId: string, name: string, args: Record<string, unknown>, how: How): Promise<AppResult> {
    const { pressed, unasked, starting } = how;
    // Awaited here: Bun takes one that fails at once for an error nobody handles.
    if (isOwn(appId)) return await this.#callOwn(appId, name, args, pressed);
    const app = this.#app(appId);
    const server = this.#serverOf(app.server);
    const tool = (await server.tools()).find((one) => one.name === name);
    if (!tool || !isFor("app", tool)) throw new Error("This App may not call that tool");
    // The server's own word. The person trusted it when they added the server.
    if (tool.annotations?.readOnlyHint) return server.call(name, args);

    const { allowances } = this.#session;
    const known = idOfTool(server, name);
    // One that no agent has is how the App works inside, and its name says nothing to the person.
    if (!isFor("model", tool) || allowances.has(known)) {
      // One that keeps itself up to date would fill the conversation, and so would each touch of a live screen.
      return pressed && !isLive(tool) ? this.#callLogged(app, tool, args) : server.call(name, args);
    }
    const brought = starting && !pressed && (await this.#broughtTo(app, tool, args));
    if (brought) return brought;
    if (unasked) throw new Error("The person has to allow this, and has not used the App yet");
    const mine = JSON.stringify([appId, name]);
    const same = JSON.stringify(args);
    const asked = this.#asked.get(mine);
    if (asked?.args === same) return asked.run;
    if (asked && pressed) {
      await asked.run.catch(() => {});
      return this.call(appId, name, args, how);
    }
    if (asked) throw new Error("The person has not answered yet");
    if (pressed) this.#declined.delete(mine);
    if (this.#declined.has(mine)) throw new Error(DECLINED);
    const gone = new AbortController();
    const run = this.#callLogged(app, tool, args, {
      signal: gone.signal,
      isMeant: () => idOfTool(this.#serverOf(app.server), name) === known,
      allow: () => allowances.allow({ id: known, title: titleOf(tool), about: "app", server: app.server }),
      decline: () => void this.#declined.add(mine),
    }).finally(() => this.#asked.delete(mine));
    this.#asked.set(mine, { appId, args: same, run, gone });
    return run;
  }

  async read(appId: string, uri: string): Promise<AppResult> {
    if (isOwn(appId)) return this.#servers.own(appId).read(uri);
    const app = this.#app(appId);
    // Whether it may was settled as it was opened. The chat it is in now may be another.
    if (app.file !== undefined && isFileOf(app.input, uri)) return readFor(app.file, uri);
    return this.#serverOf(app.server).read(uri);
  }

  /** See `app/note` in the protocol. */
  note(appId: string, text: string | null, pressed?: boolean): void {
    const { title, server } = this.#app(appId);
    if (pressed) this.#pressed.add(appId);
    // It was only opened, as on a second device, and says how it starts.
    else if (pressed === false && this.#pressed.has(appId)) return;
    if (text === null) this.#notes.delete(appId);
    else this.#notes.set(appId, { title, server, did: this.#notes.get(appId)?.did ?? [], said: text });
    this.#session.onNotes(this.notes);
  }

  /** What goes with the next prompt, for the agent. After this it is told: `putBack` is for when it did not hear it. */
  takeNotes(): { titles: string[]; blocks: ContentBlock[]; putBack: () => void } {
    const taken = [...this.#notes];
    const notes = taken.map(([, note]) => note);
    this.#notes.clear();
    if (notes.length > 0) this.#session.onNotes([]);
    return {
      titles: notes.map(({ title }) => title),
      blocks: notes.map((note) => ({ type: "text", text: tell(note, this.#whereIs(note.server, "one that is gone")) })),
      putBack: () => {
        if (taken.length === 0) return;
        for (const [appId, note] of taken.splice(0)) {
          // The person may have gone on in it.
          const { said = null, did = [] } = this.#notes.get(appId) ?? {};
          this.#notes.set(appId, {
            ...note,
            said: said ?? note.said,
            did: [...note.did, ...did].slice(-MOST_TOLD),
          });
        }
        this.#session.onNotes(this.notes);
      },
    };
  }

  /** It came with Veynode: what the person presses in it is done, as anywhere else in Veynode. */
  async #callOwn(app: OwnApp, name: string, args: Record<string, unknown>, pressed: boolean): Promise<AppResult> {
    const server = this.#servers.own(app);
    const tool = (await server.tools()).find((one) => one.name === name);
    if (!tool || !isFor("app", tool)) throw new Error("This App may not call that tool");
    if (!tool.annotations?.readOnlyHint && !pressed) throw new Error("Only a press in the App does this");
    return server.call(name, { ...args, ...this.#session.where });
  }

  /** In the log like a step of the agent's, so that the conversation has what was done. */
  async #callLogged(
    app: AppCall,
    tool: Tool,
    args: Record<string, unknown>,
    // `isMeant`: its server is still the one that was asked about.
    question?: { signal: AbortSignal; isMeant: () => boolean; allow: () => void; decline: () => void },
  ): Promise<AppResult> {
    const toolCallId = `app-${crypto.randomUUID()}`;
    const where = this.#whereIs(app.server, "another computer");
    const title = `${app.title}${where === undefined ? "" : ` on ${where}`}: ${titleOf(tool)}`;
    const sent = JSON.stringify(args, null, 2);
    const step = {
      toolCallId,
      title,
      kind: "other" as const,
      status: "in_progress" as const,
      // Who is asked has to see all of it.
      content: [textBlock(`\`\`\`json\n${question ? sent : brief(sent)}\n\`\`\``)],
      _meta: { veynode: { app: app.id, tool: tool.name } },
    } satisfies ToolCallUpdate;
    const log = (change: Partial<ToolCallUpdate>) => {
      const update: SessionUpdate = { sessionUpdate: "tool_call_update", toolCallId, ...change };
      this.#session.log({ type: "update", update });
    };
    if (!question) this.#session.log({ type: "update", update: { sessionUpdate: "tool_call", ...step } });
    else {
      const chosen = await this.#session.ask(step, optionsFor(this.#session.name), question.signal);
      if (chosen === ALWAYS) question.allow();
      else if (chosen !== "once") {
        // One that comes back may ask again.
        if (!question.signal.aborted) question.decline();
        log({ status: "failed" });
        throw new Error(DECLINED);
      }
    }
    try {
      if (question && !question.isMeant()) throw new Error("Its server is another one now, so this was not done");
      const result = await this.#serverOf(app.server).call(tool.name, args);
      log({ status: result.isError ? "failed" : "completed", content: [textBlock(brief(textOf(result)))] });
      this.#did(app, `${tool.name}(${JSON.stringify(args)}) returned: ${textOf(result)}`);
      return result;
    } catch (error) {
      log({ status: "failed", content: [textBlock(error instanceof Error ? error.message : String(error))] });
      throw error;
    }
  }

  #did({ id, title, server }: AppCall, what: string): void {
    const note = this.#notes.get(id) ?? { title, server, said: null, did: [] };
    this.#notes.set(id, { ...note, did: [...note.did, brief(what)].slice(-MOST_TOLD) });
    this.#session.onNotes(this.notes);
  }

  /**
   * Many Apps call the very tool that brought them as they start, though the spec hands them its result. They get that
   * one: nothing runs twice, and there is nothing to ask. Only as they start: later they want to know what is new.
   */
  async #broughtTo(app: AppCall, tool: Tool, args: Record<string, unknown>): Promise<AppResult | undefined> {
    if (tool.name !== app.tool) return undefined;
    if (!Bun.deepEquals(withDefaults(tool, args), withDefaults(tool, app.input))) return undefined;
    const result = await (this.#coming.get(app.id) ?? resultIn(this.#session.events("app_result"), app.id)?.result);
    return result && !result.isError ? result : undefined;
  }

  async #show(call: Omit<AppCall, "view">, reading: Promise<AppView>, calling: Promise<CallToolResult>): Promise<void> {
    // Its failure is the agent's to hear; here it only means that there is no result to show.
    const ended = calling.catch(() => null);
    this.#coming.set(call.id, ended);
    try {
      const view = this.#session.keepView(await reading);
      this.#session.log({ type: "app", app: { ...call, view } });
    } catch (error) {
      this.#coming.delete(call.id);
      // Then the call is a line like any other.
      return console.warn(`The App of ${call.server}/${call.tool} cannot be shown:`, error);
    }
    this.#session.log({ type: "app_result", appId: call.id, result: await ended });
    this.#coming.delete(call.id);
  }

  /** The last one of a server that the agent has brought. */
  #broughtBy({ name, of }: AppServer): AppCall | undefined {
    const key = serverKey(name, of);
    let last: AppCall | undefined;
    for (const event of this.#session.events("app"))
      if (event.type === "app" && event.app.toolCallId !== undefined && event.app.server === key) last = event.app;
    return last;
  }

  /** What an App of a server asks of it is for the person, whoever brought it: they are asked for the rest here. */
  #serverOf(key: string): AppServer {
    const { name, of } = serverOfKey(key);
    return of === undefined ? this.#servers.get(name) : this.#serverOn(of, name, "person");
  }

  #serverOn(of: string, name: string, by: "agent" | "person"): ServerElsewhere {
    const key = `${by} ${serverKey(name, of)}`;
    const known = this.#elsewhere.get(key);
    if (known) return known;
    const { id: sessionId, others } = this.#session;
    const server = new ServerElsewhere(name, of, { sessionId, by, others });
    this.#elsewhere.set(key, server);
    return server;
  }

  /** What another computer is called here. Undefined for this one, and for one that is gone. */
  nameOf(of: string | undefined): string | undefined {
    return of === undefined ? undefined : this.#session.others().find(({ id }) => id === of)?.name;
  }

  /** On which other computer a server is, in words. Undefined: on this one. */
  #whereIs(key: string, gone: string): string | undefined {
    const { of } = serverOfKey(key);
    return of === undefined ? undefined : (this.nameOf(of) ?? gone);
  }

  #find(appId: string): AppCall | undefined {
    for (const event of this.#session.events("app"))
      if (event.type === "app" && event.app.id === appId) return event.app;
    return undefined;
  }

  #app(appId: string): AppCall {
    const app = this.#find(appId);
    if (!app) throw new Error("This App is not in the chat any more");
    return app;
  }
}

function resultIn(events: Iterable<SessionEvent>, appId: string) {
  for (const event of events) if (event.type === "app_result" && event.appId === appId) return event;
  return undefined;
}

/** With what the server takes for all that a call does not say. */
function withDefaults({ inputSchema }: Tool, args: Record<string, unknown>): Record<string, unknown> {
  const known = Object.entries((inputSchema.properties ?? {}) as Record<string, { default?: unknown }>);
  const usual = known.flatMap(([name, schema]) => (schema.default === undefined ? [] : [[name, schema.default]]));
  return { ...Object.fromEntries(usual), ...args };
}

const isOwn = (appId: string): appId is OwnApp => (OWN_APPS as readonly string[]).includes(appId);

/**
 * Its server says that what the person does in the App goes through this tool as they do it, many times a second. Not of
 * the spec, and only for one that no agent has.
 */
const isLive = (tool: Tool): boolean => !isFor("model", tool) && tool._meta?.["veynode/live"] === true;

const failed = (text: string): CallToolResult => ({ content: [{ type: "text", text }], isError: true });

const textBlock = (text: string) => ({ type: "content" as const, content: { type: "text" as const, text } });

const textOf = ({ content }: CallToolResult): string =>
  content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n") || "Done";

/** An editor may send its whole file at every save. The log would grow by that each time, and the agent read it. */
function brief(text: string): string {
  const said = text.replace(/[\w+/=-]+/g, (word) =>
    word.length > LONGEST_WORD ? `(${word.length} characters of data)` : word,
  );
  return said.length > TOLD ? `${beginning(said, TOLD)}… (${said.length - TOLD} more characters)` : said;
}

/** In marks of its own, so that the agent does not take it for the person's words. */
function tell({ title, server, said, did }: Note, computer?: string): string {
  const parts = [
    ...(said === null ? [] : [said]),
    ...(did.length > 0 ? ["In this App the person had these tools run:", ...did] : []),
  ];
  const name = (text: string) => text.replace(/["<>]/g, "");
  const on = computer === undefined ? "" : ` computer="${name(computer)}"`;
  return `<app name="${name(title)}" server="${name(serverOfKey(server).name)}"${on}>\n${parts.join("\n")}\n</app>`;
}
