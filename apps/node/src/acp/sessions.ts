import {
  canRun,
  canSend,
  type Interrupted,
  type Params,
  type PastSession,
  type PromptContent,
  type ScheduledTask,
  type Session,
  type SignInPage,
} from "@veynode/protocol";
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, sep } from "node:path";

import { nextTitle } from "../bench/terminals";
import { TABS_PAGE } from "../mcp/running-tools";
import { plainPath } from "../programs";
import type { SessionRecord, SessionStore } from "../store/session-store";
import { type AgentProgram, isInTerminal, lineOf, signInLineOf, updateAgent } from "./agents";
import { type Around, isBusy, type SessionListener } from "./base-session";
import { Global } from "./global";
import type { Told } from "./history";
import type { KnownAgents } from "./known-agents";
import { Letters } from "./letters";
import { AgentSession, type Offer, type Start } from "./session";
import { signInItself } from "./own-sign-in";
import { searchChats } from "./search";
import { modelsIn, onlyReading, readsNever, type Setting } from "./session-state";
import { TerminalSession } from "./terminal-session";

/** `onRemoved`: also for the side chats that went with a session, or with their tab. */
type Listener = Omit<SessionListener, "onSideGone"> & { onRemoved: (sessionId: string) => void };

/** So many chats a page shows with what was said in them, and so long apart their logs are read, which may be long. */
const SHOWN = 8;
const APART_MS = 250;

/** It takes a tenth of a second, unless something hangs. */
const HOLDING_MS = 5000;

/** So many prompts come back with the arrows, from this chat and so many others. */
const MOST_RECALLED = 100;
const MOST_RECALLED_CHATS = 5;

/** What Global can open by itself. An App only by its entry: the others are of a conversation. */
const ALONE: ReadonlySet<Params<"bench/open">["kind"]> = new Set(["entry", "web", "terminal", "desktop"]);

/**
 * A chat as the node finds it when it starts. What it did in the background ended with the node, and one from before the
 * end was kept was done when it last changed.
 */
function asLeft({ background, ...session }: Session): Session {
  const { createdAt, updatedAt, endedAt } = session;
  return { ...session, endedAt: background ? updatedAt : (endedAt ?? Math.max(createdAt, updatedAt)) };
}

/** All sessions of this computer. */
export class Sessions {
  readonly #agents: KnownAgents;
  readonly #store: SessionStore;
  readonly #around: Around;
  readonly #listener: SessionListener;
  /** What the agents still have of chats that were deleted here. */
  readonly #deleted: Set<string>;
  readonly #onRemoved: Listener["onRemoved"];
  readonly #sessions = new Map<string, AgentSession | TerminalSession>();
  readonly global: Global;
  /** By agent. */
  readonly #offers = new Map<string, Offer>();

  constructor(
    around: Omit<Around, "listener" | "chats" | "running" | "logOf" | "originMoved" | "letters">,
    { onRemoved, ...listener }: Listener,
  ) {
    const { agents, store, servers, terminals } = around;
    this.#agents = agents;
    this.#store = store;
    this.#deleted = store.deleted();
    this.#onRemoved = onRemoved;
    this.#listener = {
      ...listener,
      onSession: (session) => {
        listener.onSession(session);
        this.#nameTab(session);
      },
      onSideGone: (id) => this.#sessions.has(id) && this.remove(id),
    };
    const agentsOf = () => this.#agentSessions();
    const letters = new Letters(
      (id) => agentsOf().find(({ session }) => session.id === id),
      agentsOf,
      (agent) => agents.find(agent)?.name ?? agent,
    );
    this.#around = {
      ...around,
      listener: this.#listener,
      chats: {
        list: () => this.list(),
        archive: (id, archived) => this.archive(id, archived),
        rename: (id, title) => this.get(id).rename(title),
        remove: (id) => this.remove(id),
        pin: (id, pinned) => this.get(id).pin(pinned),
        models: (agent) => this.#modelsOf(agent),
        begin: (agent, folder, text, { title, by, reports, model, changes }) => {
          const { id } = this.create(agent, folder, [], { startedBy: by }, { model, changes });
          try {
            const chat = this.withAgent(id);
            chat.receive([text, letters.letter("began", by, "It began this chat")], reports ? by : undefined);
            chat.rename(title);
            letters.link(by, id);
          } catch (error) {
            this.dropDraft(id);
            throw error;
          }
          return id;
        },
      },
      running: {
        all: () =>
          [this.global, ...this.#sessions.values()]
            .filter(({ draft }) => !draft)
            .map((one) => ({
              chat: one === this.global ? TABS_PAGE : one.session.id,
              title: one.session.title,
              tasks: one.state.tasks,
              tabs: one.bench.state.tabs.filter((tab) => canRun(tab) || canSend(tab)),
            })),
        stopTask: (chat, task) => this.withAgent(this.#placeOf(chat)).stopTask(task),
        close: (chat, tabs) => this.get(this.#placeOf(chat)).bench.close(tabs),
        send: (chat, tab, to) => this.sendTab(this.#placeOf(chat), tab, this.#placeOf(to)),
      },
      logOf: (id) => this.withAgent(id).events.entries(0),
      originMoved: (from, backTo) => agentsOf().forEach((one) => one.originMoved(from, backTo)),
      letters,
    };
    servers.onChange((which) => {
      if (which === "servers") this.serversChanged();
      for (const session of this.#agentSessions()) session.lookAtSignIn();
    });
    agents.onChange((stale) => {
      if (stale === undefined) return;
      const isHere = agents.find(stale)?.installed?.() !== false;
      if (isHere) this.#begunAnew(stale);
      else for (const one of agentsOf()) if (one.session.agent === stale) one.agentChanged();
    });
    const records = store.all();
    this.global = new Global(this.#around, records.find(({ isSidebar }) => isSidebar) ?? this.#newGlobal());
    for (const record of records) {
      if (record.isSidebar) continue;
      const { id, agent } = record.session;
      const program = agent === undefined ? undefined : agents.find(agent);
      try {
        if (program) {
          const { background } = record.session;
          this.#add(program, { ...record, session: asLeft(record.session) }, undefined, background);
        } else if (agent === undefined) this.#sessions.set(id, new TerminalSession(this.#around, record));
      } catch (error) {
        console.warn(`Session ${id} is left out:`, error);
      }
    }
    const all = store.ids();
    for (const [id, { session }] of this.#sessions) {
      const { parentSessionId: parent } = session;
      if (parent === undefined) continue;
      // Left out with the one it belongs to: a damaged file, or an agent this version does not know.
      if (!this.#sessions.has(parent) && all.includes(parent)) this.#sessions.delete(id);
      // The node stopped before the tab it was in was gone for good.
      else if (!this.#hasTab(session)) this.remove(id);
    }
    // The shells of one that was left out are not known here.
    if (store.ids().every((id) => this.find(id)))
      void terminals.keep([this.global, ...this.#sessions.values()].flatMap((session) => session.terminals.ids));
    // The node stopped while they worked for another.
    setTimeout(() => agentsOf().forEach((one) => one.reportBack()), APART_MS).unref();
    // Those from before a chat said what was said in it last.
    const silent = [...this.#sessions.values()]
      .filter((one) => one instanceof AgentSession)
      .sort((a, b) => b.session.updatedAt - a.session.updatedAt)
      .slice(0, SHOWN)
      .filter(({ session }) => session.said === undefined);
    for (const [i, session] of silent.entries()) setTimeout(() => session.tellWords(), (i + 1) * APART_MS).unref();
  }

  /** The id of what an agent calls by it. */
  #placeOf(chat: string): string {
    return chat === TABS_PAGE ? this.global.session.id : chat;
  }

  #newGlobal(): SessionRecord {
    const now = Date.now();
    const id = crypto.randomUUID();
    const record: SessionRecord = {
      session: {
        id,
        cwd: plainPath(homedir()),
        noFolder: true,
        title: "",
        status: "idle",
        createdAt: now,
        updatedAt: now,
      },
      agentSessionId: null,
      state: { config: [], commands: [], usage: null },
      isSidebar: true,
    };
    this.#store.save(record);
    return record;
  }

  #add(
    program: AgentProgram,
    record: SessionRecord,
    draft?: { wanted: Setting[]; start?: Start | undefined },
    wasBeside = false,
  ): AgentSession {
    const { id, parentSessionId } = record.session;
    const session = new AgentSession(program, this.#around, record, this.#offerOf(program.id), {
      ...(draft && { draft }),
      wasBeside,
      ...(parentSessionId !== undefined && {
        parent: {
          idIn: () => this.withAgent(parentSessionId).idIn(program.id),
          missed: () => this.withAgent(parentSessionId).missedBy(program.id),
          files: this.#store.filesOf(parentSessionId),
          beside: () => this.find(parentSessionId),
        },
      }),
    });
    this.#sessions.set(id, session);
    return session;
  }

  /** Whether a web page still has its tab, or can get it back. */
  hasWebTab(tabId: string): boolean {
    return [this.global, ...this.#sessions.values()].some(({ bench }) => bench.all.some(({ id }) => id === tabId));
  }

  /** Whether a side chat still has its tab. */
  #hasTab({ id, parentSessionId = "" }: Session): boolean {
    return this.#sessions.get(parentSessionId)?.hasSideChat(id) ?? false;
  }

  /** The tab of a side chat has its title, once it has one. */
  #nameTab({ id, title, parentSessionId }: Session): void {
    const bench = parentSessionId === undefined ? undefined : this.#sessions.get(parentSessionId)?.bench;
    const tab = bench?.all.find((one) => one.kind === "chat" && one.sessionId === id);
    if (bench && tab?.kind === "chat" && title && tab.title !== title)
      bench.change(tab.id, (now) => ({ ...now, title }));
  }

  #offerOf(agent: string): Offer {
    const offer = this.#offers.get(agent) ?? {};
    this.#offers.set(agent, offer);
    return offer;
  }

  /** What an agent offered last, here or in any chat. None are known before its first one. */
  #modelsOf(agent: string): { id: string; name: string }[] {
    const inChat = this.#agentSessions()
      .filter(({ session }) => session.agent === agent)
      .toSorted((a, b) => b.session.updatedAt - a.session.updatedAt)
      .find(({ state }) => modelsIn(state.config).length > 0);
    return modelsIn([this.#offerOf(agent).models ?? inChat?.state.config ?? []].flat());
  }

  /** Puts a chat away with those that it began and that rest, or takes them back together. */
  archive(id: string, archived: boolean, at = Date.now()): void {
    const chat = this.withAgent(id);
    const { archivedAt } = chat.session;
    chat.archive(archived, at, (side) => {
      const session = this.find(side)?.session;
      return session !== undefined && (isBusy(session) || session.background === true);
    });
    for (const { session, draft } of this.#agentSessions()) {
      if (session.startedBy !== id || draft) continue;
      const goesAlong = archived
        ? session.archivedAt === undefined && !isBusy(session)
        : archivedAt !== undefined && session.archivedAt === archivedAt;
      if (goesAlong) this.archive(session.id, archived, at);
    }
  }

  /** The agents get other tools from now on. */
  /** Whether other programs can be at work in the sessions of an agent, where it can be shared. */
  sharingChanged(): void {
    for (const session of this.#sessions.values())
      if (session instanceof AgentSession && session.canBeShared) session.serversChanged();
  }

  serversChanged(): void {
    for (const session of [this.global, ...this.#sessions.values()]) session.serversChanged();
  }

  list(): Session[] {
    return [...this.#sessions.values()].flatMap(({ draft, session }) => (draft ? [] : [session]));
  }

  /** Not in the side chats, which are in a tab of another, nor in the runs of tasks. */
  search(
    { text, computer = "", after }: Params<"session/search">,
    signal: AbortSignal,
  ): ReturnType<typeof searchChats> {
    const chats = this.list().filter(({ parentSessionId, run }) => parentSessionId === undefined && !run);
    const namesOf = ({ agent = "" }: Session) => [this.#agents.find(agent)?.name ?? "", computer];
    return searchChats(chats, { text, after, namesOf, logOf: (id) => this.#store.logOf(id), signal });
  }

  /**
   * Something waits for the person's answer. What an App asks where there is no conversation is in no list: only a page
   * that has that session open shows it.
   */
  isAsking(isOpen: (id: string) => boolean): boolean {
    return [this.global, ...this.#sessions.values()].some(
      ({ isAsking, session }) => isAsking && (session.agent !== undefined || isOpen(session.id)),
    );
  }

  /** The chats that a restart would break into. A side chat goes by the one it is beside. */
  brokenOff(): Session[] {
    return this.#pagesOf(this.#agentSessions().filter(({ breaksOff }) => breaksOff));
  }

  /** Where these terminals are, in the words that a person knows them by. */
  withTerminals(ids: string[]): Interrupted {
    return [this.global, ...this.#sessions.values()].flatMap((one) =>
      one.terminals.ids.some((id) => ids.includes(id))
        ? [
            {
              sessionId: one.session.id,
              title: one === this.global ? "Terminal in Tabs" : `Terminal in ${one.session.title || "New chat"}`,
            },
          ]
        : [],
    );
  }

  get isAtWork(): boolean {
    return this.#agentSessions().some(({ isAtWork }) => isAtWork);
  }

  #pagesOf(working: AgentSession[]): Session[] {
    return [...new Set(working.map(({ session }) => this.get(session.parentSessionId ?? session.id).session))];
  }

  /** Whether one of them sends something within so many ms. */
  isDueWithin(ms: number): boolean {
    return this.#agentSessions().some((one) => one.isDueWithin(ms));
  }

  #agentSessions(): AgentSession[] {
    return [...this.#sessions.values()].filter((one) => one instanceof AgentSession);
  }

  find(id: string): AgentSession | TerminalSession | Global | undefined {
    return id === this.global.session.id ? this.global : this.#sessions.get(id);
  }

  get(id: string): AgentSession | TerminalSession | Global {
    const session = this.find(id);
    if (!session) throw new Error("This chat does not exist");
    return session;
  }

  /** For what only a conversation has. */
  withAgent(id: string): AgentSession {
    const session = this.get(id);
    if (session instanceof AgentSession) return session;
    throw new Error("This is a terminal: no agent works in it");
  }

  /** What was asked in this chat, after what was asked in the last others in its folder. The newest is at the end. */
  promptsFor(id: string): string[] {
    const here = this.withAgent(id);
    const { cwd } = here.session;
    const others = [...this.#sessions.values()]
      .filter((one) => one instanceof AgentSession)
      .filter(
        (one) =>
          one !== here && !one.draft && !one.session.parentSessionId && !one.session.run && one.session.cwd === cwd,
      )
      .toSorted((a, b) => b.session.updatedAt - a.session.updatedAt);
    const prompts: string[] = [];
    // Each log has to be read.
    for (const one of [here, ...others.slice(0, MOST_RECALLED_CHATS)])
      for (const words of one.promptsBack()) if (prompts.push(words) === MOST_RECALLED) return prompts.reverse();
    return prompts.reverse();
  }

  /** Starts a run of a scheduled task. What it may do is the task's, which the chat asks for by itself. */
  beginRun({ id: task, agent, cwd, name, text }: ScheduledTask): string {
    const { id } = this.create(agent, cwd, [], { run: { task } });
    const chat = this.withAgent(id);
    try {
      chat.prompt([{ type: "text", text }]);
      chat.rename(name);
    } catch (error) {
      this.dropDraft(id);
      throw error;
    }
    return id;
  }

  /** Lets go of a run, unless the person went on with it. */
  dropRun(id: string): void {
    if (this.#sessions.get(id)?.session.run) this.remove(id);
  }

  /** Runs of a task that is not known any more would be nowhere to be seen. */
  adoptRuns(isKnown: (task: string) => boolean): void {
    for (const one of this.#agentSessions()) {
      const { run } = one.session;
      if (run && !isKnown(run.task)) one.adopt();
    }
  }

  #programOf(agent: string): AgentProgram {
    const program = this.#agents.find(agent);
    if (!program) throw new Error(`There is no agent called ${agent}`);
    return program;
  }

  /** A session without a prompt yet, its agent on the way. Whoever creates it drops it if none comes. */
  create(
    agent: string,
    folder: string | undefined,
    wanted: Setting[],
    { folders, ...of }: Pick<Session, "run" | "startedBy" | "folders"> = {},
    start?: Start,
  ): Session {
    const program = this.#programOf(agent);
    if (folder !== undefined) checkFolder(folder);
    folders?.forEach(checkFolder);
    const now = Date.now();
    const id = crypto.randomUUID();
    const place =
      folder === undefined ? { cwd: plainPath(this.#store.makeFolder(id)), noFolder: true as const } : { cwd: folder };
    const record: SessionRecord = {
      session: {
        id,
        agent,
        ...place,
        title: "",
        status: "idle",
        createdAt: now,
        updatedAt: now,
        ...of,
        ...withFolders(folders),
      },
      agentSessionId: null,
      state: { config: [], commands: [], usage: null },
    };
    const session = this.#add(program, record, { wanted, start });
    session.prepare();
    return session.session;
  }

  setFolders(id: string, folders: string[]): void {
    const session = this.withAgent(id);
    // One that is gone meanwhile may stay, or none of the others could be taken away.
    for (const folder of folders) if (!session.session.folders?.includes(folder)) checkFolder(folder);
    session.setFolders(withFolders(folders).folders);
  }

  /** A session that is a terminal. `agent`: the one whose own program is started in it. */
  createTerminal(agent: string | undefined, folder: string | undefined): Session {
    const program = agent === undefined ? undefined : this.#programOf(agent);
    if (program && !isInTerminal(program)) throw new Error(`${program.name} is not installed for the terminal`);
    return this.#typeInTerminal(program?.name ?? "Terminal", program?.cli && `${lineOf(program.cli)}\r`, folder);
  }

  /** `line` installs the agent. The person starts it, who sees it first. One that is there for that already is enough. */
  install(agent: string, line: string): Session {
    const there = this.list().find(({ installs }) => installs?.agent === agent);
    if (there) return there;
    const name = this.#nameOf(agent);
    return this.#typeInTerminal(`Install ${name}`, line, undefined, { installs: { agent, name } });
  }

  async runInstall(id: string): Promise<void> {
    const session = this.get(id);
    const { installs } = session.session;
    const line = installs && this.#agents.find(installs.agent)?.install;
    if (!(session instanceof TerminalSession) || line === undefined)
      throw new Error("This terminal is not there to install an agent");
    await session.install(line);
  }

  signIn(agent: string, line: string): Session {
    return this.#typeInTerminal(`Sign in to ${this.#nameOf(agent)}`, line, undefined, { signsInTo: agent });
  }

  /** Its own program updates it. A page where a chat is to begin with it then hears what that can be set to. */
  async update(agent: string): Promise<void> {
    await updateAgent(this.#programOf(agent));
    this.#begunAnew(agent);
  }

  /** The same for one that somebody has signed in to, with nothing to see but the page for that. */
  async signInUnseen(
    agent: string,
    isAway: boolean,
    attempt: string,
    onPage: (page: SignInPage) => void,
  ): Promise<void> {
    const program = this.#programOf(agent);
    await this.#agents.going.run(agent, isAway ? "away" : "here", attempt, onPage, (told) =>
      signInItself(program, isAway, told),
    );
    this.#begunAnew(agent);
  }

  #begunAnew(agent: string): void {
    for (const session of this.#sessions.values()) {
      if (!(session instanceof AgentSession) || session.session.agent !== agent) continue;
      session.agentChanged();
      if (session.draft) session.prepare();
    }
  }

  /** The same with the agent's own program. `isAway`: for somebody who is not at this computer. */
  signInWithItself(agent: string, isAway: boolean): Session {
    return this.signIn(agent, this.#signInLine(agent, isAway));
  }

  #signInLine(agent: string, isAway: boolean): string {
    const program = this.#programOf(agent);
    const line = signInLineOf(program, isAway);
    if (line === undefined) throw new Error(`Nobody knows here how to sign in to ${program.name}`);
    return `${line}\r`;
  }

  #nameOf(agent: string): string {
    return this.#around.agents.find(agent)?.name ?? agent;
  }

  /** A session that is a terminal, with a line typed into it. */
  #typeInTerminal(
    name: string,
    first: string | undefined,
    folder?: string,
    more?: Pick<Session, "signsInTo" | "installs">,
  ): Session {
    if (folder !== undefined) checkFolder(folder);
    const now = Date.now();
    const place = folder === undefined ? { cwd: plainPath(homedir()), noFolder: true as const } : { cwd: folder };
    const beside = this.list().filter(({ cwd, noFolder }) => (noFolder ? undefined : cwd) === folder);
    const title = nextTitle(
      name,
      beside.map((session) => session.title),
    );
    const record: SessionRecord = {
      session: { id: crypto.randomUUID(), ...more, ...place, title, status: "idle", createdAt: now, updatedAt: now },
      agentSessionId: null,
      state: { config: [], commands: [], usage: null },
    };
    this.#store.save(record);
    const { session } = record;
    this.#sessions.set(session.id, new TerminalSession(this.#around, record, first));
    this.#listener.onSession(session);
    return session;
  }

  /** Opens a tab beside a session, or goes to the one that is there. `isAway`: for somebody who is not at this computer. */
  openTab(params: Params<"bench/open">, isAway = false): string | Promise<string> {
    const session = this.get(params.sessionId);
    const { bench, apps, terminals } = session;
    if (session === this.global && !ALONE.has(params.kind)) throw new Error("This needs a chat");
    if (params.kind === "blank") return bench.open({ id: `blank-${crypto.randomUUID()}`, kind: "blank" });
    if (params.kind === "own") {
      const { app, instead } = params;
      this.#around.servers.own(app);
      return bench.open({ id: app, kind: "own", app }, instead);
    }
    if (params.kind === "details" || params.kind === "files" || params.kind === "desktop")
      return bench.open({ id: params.kind, kind: params.kind }, params.instead);
    if (params.kind === "screen") {
      const { of, name, instead } = params;
      return bench.open({ id: `screen-${of}`, kind: "screen", of, name }, instead);
    }
    if (params.kind === "file") return session.openFile(params.path, params.instead);
    if (params.kind === "terminal") {
      const { instead, signsInTo } = params;
      if (signsInTo === undefined)
        return terminals.add(instead, params.for === "browser" ? this.#around.web.allowing : undefined);
      return terminals.add(instead, this.#signInLine(signsInTo, isAway));
    }
    if (params.kind === "chat") return this.openSide(params.sessionId, params);
    const show = (appId: string, instead?: string) =>
      bench.open({ id: `app-${appId}`, kind: "app", appId, ...apps.tab(appId) }, instead);
    if (params.kind === "app") return show(params.appId);
    if (params.kind === "web") return bench.openWeb(params.url, params.instead);
    return apps.open(params).then((appId) => {
      const before = bench.all.find((tab) => tab.kind === "app" && apps.isAgain(appId, tab.appId));
      // The file may be another by now. It stays where the person has it.
      if (before) bench.change(before.id, () => ({ id: `app-${appId}`, kind: "app", appId, ...apps.tab(appId) }));
      return show(appId, params.instead);
    });
  }

  /**
   * Opens a side chat in a tab of its own beside a session. Its agent starts with the first prompt, and knows what was
   * said up to then.
   */
  openSide(
    parentId: string,
    { instead, prompt }: { instead?: string | undefined; prompt?: PromptContent[] | undefined } = {},
  ): string {
    const { session: parent, state, bench } = this.withAgent(parentId);
    const program = this.#agents.find(parent.agent ?? "");
    if (!program || parent.parentSessionId !== undefined) throw new Error("A side chat has none of its own");
    // Else it would fail with the first question. Until the agent has started nobody knows.
    if (state.config.length > 0 && !onlyReading(state.config)) throw readsNever(program.name);
    const now = Date.now();
    const id = crypto.randomUUID();
    const record: SessionRecord = {
      session: {
        ...parent,
        id,
        parentSessionId: parentId,
        run: undefined,
        title: "",
        status: "idle",
        asking: undefined,
        takeover: undefined,
        said: undefined,
        unseen: undefined,
        createdAt: now,
        updatedAt: now,
      },
      agentSessionId: null,
      // Set as its parent is, but for the mode.
      state: { config: state.config, commands: state.commands, usage: null },
    };
    this.#store.save(record);
    this.#listener.onSession(this.#add(program, record).session);
    const tabId = bench.open({ id: `chat-${id}`, kind: "chat", title: "Side chat", sessionId: id }, instead);
    if (prompt) this.withAgent(id).prompt(prompt);
    return tabId;
  }

  /**
   * Begins another chat with all that was said in one before this prompt, or with all of it. Its agent knows that, and
   * nothing of the rest.
   */
  branch(from: string, seq?: number): { session: Session; prompt: PromptContent[] } {
    const chat = this.withAgent(from);
    const { agent = "", cwd, folders, noFolder, title, parentSessionId } = chat.session;
    if (parentSessionId !== undefined) throw new Error("A side chat has none of its own");
    const program = this.#programOf(agent);
    const { config, commands } = chat.state;
    const { log, ...known } = seq === undefined ? chat.whole() : chat.before(seq);
    const now = Date.now();
    const id = crypto.randomUUID();
    const record: SessionRecord = {
      session: {
        ...{ id, agent, cwd, ...(noFolder && { noFolder }), ...withFolders(folders) },
        ...{ title: this.#nextTitle(title), status: "idle", createdAt: now, updatedAt: now },
      },
      renamed: true,
      agentSessionId: null,
      state: { config, commands, usage: null },
      ...known,
      ...(known.from === undefined && { seen: 0, backTo: undefined }),
    };
    this.#store.save(record);
    this.#store.copy(from, id, log);
    const added = this.#add(program, record);
    added.begunFrom(chat.session);
    this.#listener.onSession(added.session);
    added.prepare();
    if (seq === undefined) return { session: added.session, prompt: [] };
    const files = this.#store.filesOf(from) + sep;
    const prompt = chat
      .sent(seq)
      .map((block) =>
        block.type === "path" && block.path.startsWith(files)
          ? { ...block, path: join(this.#store.filesOf(id), block.path.slice(files.length)) }
          : block,
      );
    return { session: added.session, prompt };
  }

  /** "Fix it", "Fix it (2)", "Fix it (3)". */
  #nextTitle(title: string): string {
    const name = title.replace(/ \(\d+\)$/, "");
    const taken = new Set(this.list().map((one) => one.title));
    for (let i = 2; ; i++) if (!taken.has(`${name} (${i})`)) return `${name} (${i})`;
  }

  /** Another agent goes on with a session. */
  changeAgent(id: string, agent: string): void {
    const program = this.#programOf(agent);
    this.withAgent(id).handTo(program, this.#offerOf(program.id));
  }

  /** The one that goes on with this session of the agent, or did before it got another agent. */
  of(agent: string, agentSessionId: string): Session | undefined {
    for (const one of this.#sessions.values())
      if (one instanceof AgentSession && one.idIn(agent) === agentSessionId) return one.session;
    return undefined;
  }

  /** Those that another program may go on with: of these, and those where something waits until it rests. */
  toFollow(open: Set<string>): AgentSession[] {
    return [...this.#sessions.values()].filter(
      (one): one is AgentSession =>
        one instanceof AgentSession && (open.has(one.session.id) || one.toFollow?.waits === true),
    );
  }

  /** One of which only the title is known here yet. */
  unread(id: string): AgentSession | undefined {
    const one = this.get(id);
    return one instanceof AgentSession && one.isUnread ? one : undefined;
  }

  /** Has these sessions of an agent among the chats, as they are now. */
  sync(agent: string, past: PastSession[]): void {
    const program = this.#programOf(agent);
    const known = new Map(this.#agentSessions().map((one) => [one.idIn(agent), one]));
    for (const { id: agentSessionId, title, cwd, updatedAt } of past) {
      const one = known.get(agentSessionId);
      if (one?.isSynced) one.resync(title, updatedAt);
      if (one || this.#deleted.has(agentSessionId)) continue;
      const id = crypto.randomUUID();
      const record: SessionRecord = {
        session: { id, agent, cwd, title: title || "Untitled chat", status: "idle", createdAt: updatedAt, updatedAt },
        agentSessionId,
        state: { config: [], commands: [], usage: null },
        synced: true,
      };
      this.#store.save(record);
      this.#listener.onSession(this.#add(program, record).session);
    }
  }

  /** Something was written in these a moment ago. */
  wentOn(agent: string, agentSessionIds: string[]): void {
    if (agentSessionIds.length === 0) return;
    const those = new Set(agentSessionIds);
    for (const one of this.#agentSessions())
      if (one.isSynced && those.has(one.idIn(agent) ?? "")) one.resync("", Date.now());
  }

  /** Takes away those last used before then that are only here because an agent has them. The agents keep them. */
  dropSynced(before = Infinity): void {
    for (const one of this.#agentSessions())
      if (one.isSynced && one.session.pinnedAt === undefined && one.session.updatedAt < before)
        this.#drop(one.session.id);
  }

  /** Makes a session of one that its agent told. */
  add(agent: string, { past, entries, config }: Told): Session {
    const known = this.of(agent, past.id);
    if (known) return known;
    const program = this.#programOf(agent);
    const { cwd, updatedAt } = past;
    const id = crypto.randomUUID();
    const title = past.title || "Untitled chat";
    const record: SessionRecord = {
      session: { id, agent, cwd, title, status: "idle", createdAt: Date.now(), updatedAt },
      agentSessionId: past.id,
      state: { config, commands: [], usage: null },
    };
    this.#store.save(record);
    const added = this.#add(program, record);
    added.withoutSecrets(entries).forEach((entry, i) => added.events.add({ seq: i + 1, at: updatedAt, ...entry }));
    added.write();
    this.#listener.onSession(added.session);
    return added.session;
  }

  /** Takes a tab from one to another, or to Global or from there. */
  async sendTab(id: string, tabId: string, to: string): Promise<string> {
    const [from, there] = [this.get(id), this.get(to)];
    if (from === there) throw new Error("This tab is there already");
    if (there.draft || there.session.parentSessionId !== undefined) throw new Error("This chat has no tabs");
    return await there.takeTab(from, tabId);
  }

  /** Takes a tab away from all of them. */
  dropTab(tabId: string): void {
    for (const { bench } of this.#sessions.values()) bench.drop(tabId);
  }

  isDraft(id: string): boolean {
    return this.#sessions.get(id)?.draft ?? false;
  }

  /** Ends a session that never had a prompt. Any other stays. */
  dropDraft(id: string | undefined): void {
    const session = id === undefined ? undefined : this.#sessions.get(id);
    if (!session?.draft) return;
    this.#sessions.delete(session.session.id);
    session.terminals.endAll();
    session.end();
    this.#store.remove(session.session.id);
  }

  remove(id: string): void {
    const session = this.get(id);
    const known = session instanceof AgentSession ? session.idsInAgents : [];
    this.#drop(id);
    if (known.length === 0) return;
    for (const one of known) this.#deleted.add(one);
    this.#store.saveDeleted(this.#deleted);
  }

  #drop(id: string): void {
    const session = this.get(id);
    if (session === this.global) throw new Error("Tabs cannot be removed");
    this.#sessions.delete(id);
    if (session instanceof AgentSession) session.reportGone();
    session.terminals.endAll();
    for (const tab of session.bench.all) if (tab.kind === "web") this.#around.web.gone(tab.id);
    session.end();
    this.#store.remove(id);
    this.#onRemoved(id);
    // It may be a run that was not over: its own end tells nobody.
    this.#around.scheduled.rests(id);
    for (const [side, { session: one }] of this.#sessions) if (one.parentSessionId === id) this.remove(side);
  }

  /** The node starts again in a moment: what works goes on until then. */
  async hold(): Promise<void> {
    const holding = this.#agentSessions().map((one) =>
      one.hold().catch((error: Error) => console.warn(`The agent of ${one.session.id} ends with this node:`, error)),
    );
    await Promise.race([Promise.all(holding), Bun.sleep(HOLDING_MS)]);
  }

  /** The node stops. The terminals go on without it. */
  close(): void {
    for (const [id, session] of this.#sessions) {
      this.dropDraft(id);
      session.end();
    }
    this.global.end();
  }
}

const withFolders = (folders: string[] = []): Pick<Session, "folders"> =>
  folders.length > 0 ? { folders: [...new Set(folders)] } : {};

function checkFolder(path: string): void {
  if (!isAbsolute(path) || !statSync(path, { throwIfNoEntry: false })?.isDirectory())
    throw new Error(`${path} is not a folder`);
}
