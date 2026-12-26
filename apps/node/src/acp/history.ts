import { methods, type SessionUpdate } from "@agentclientprotocol/sdk";
import type { PastSession, Results, SessionConfigOption, SessionEntry } from "@veynode/protocol";
import { existsSync } from "node:fs";
import { homedir } from "node:os";

import { plainPath } from "../programs";
import type { AgentProgram } from "./agents";
import type { KnownAgents } from "./known-agents";
import type { AgentConnection, AgentHandlers } from "./connection";
import { replayed } from "./replay";
import { configOf } from "./session-state";

/** What an agent told of a session it has. */
export type Told = { past: PastSession; entries: SessionEntry[]; config: SessionConfigOption[] };

/** Not in ACP, but what the adapters of Claude Code and Codex agreed on. */
const READ = "_session/read";
/** An agent nobody asks for this long is stopped. */
const IDLE_MS = 60_000;
/** After this, a list is read again. */
const FRESH_MS = 30_000;
/** A list is answered after this with what there is so far. */
const ANSWER_MS = 700;
/** Some agents have thousands of sessions, and tell them 25 at a time. */
const MOST_PAGES = 100;

/** The sessions one agent has. It has a process of its own for this, which runs in no session's folder. */
class AgentHistory {
  readonly #program: AgentProgram;
  readonly #told = new Map<string, SessionUpdate[]>();
  #connection: Promise<AgentConnection> | undefined;
  #process: AbortController | undefined;
  #idle: Timer | undefined;
  #list: { past: PastSession[]; cursor: string | null | undefined; pages: number; at: number } | undefined;
  /** One thing at a time: two would read the same page twice. */
  #last: Promise<unknown> = Promise.resolve();

  constructor(program: AgentProgram) {
    this.#program = program;
  }

  /** Those that `fits`, as many as `limit`. */
  list(fits: (past: PastSession) => boolean, limit: number): Promise<Results["history/list"]> {
    return this.#run(async (connection) => {
      if (this.#list && Date.now() - this.#list.at > FRESH_MS) this.#list = undefined;
      const enough = Date.now() + ANSWER_MS;
      const late = await this.#until(connection, (past) =>
        past.filter(fits).length > limit || (past.length > 0 && Date.now() > enough) ? true : undefined,
      );
      const all = this.#list?.past.filter(fits) ?? [];
      const more = all.length > limit;
      return { sessions: all.slice(0, limit), more, reading: late === true && !more };
    });
  }

  read(id: string): Promise<Told> {
    return this.#run(async (connection) => {
      const { capabilities, reads } = connection;
      const past = await this.#until(connection, (list) => list.find((one) => one.id === id));
      if (!past) throw new Error(`${this.#program.name} does not have this chat any more`);
      if (!capabilities.loadSession && !reads) throw new Error(`${this.#program.name} cannot show an earlier chat`);
      // Before: what comes meanwhile is found by whoever follows it.
      const elsewhere = await this.#program.elsewhere?.(id, past.cwd);
      const { updates, config } = await this.#tell(connection, id, past.cwd);
      const entries = replayed(updates);
      if (elsewhere?.works && entries.at(-1)?.type === "turn_end") entries.pop();
      return { past, entries, config };
    });
  }

  /** All that was said and done in a session, as it is now. */
  updates(id: string, cwd: string): Promise<SessionUpdate[]> {
    return this.#run(async (connection) => (await this.#tell(connection, id, cwd)).updates);
  }

  /** So many of its sessions as it tells at once, the last used first, and where the next ones begin. */
  page(cursor?: string): Promise<{ past: PastSession[]; next: string | undefined }> {
    return this.#run((connection) => this.#page(connection, cursor));
  }

  async #page({ agent, capabilities }: AgentConnection, cursor: string | undefined) {
    if (!capabilities.sessionCapabilities?.list)
      throw new Error(`${this.#program.name} does not say which chats it has`);
    const { sessions, nextCursor } = await agent.request(methods.agent.session.list, cursor ? { cursor } : {});
    const past = sessions
      // An agent cannot go on in a folder that is gone.
      .filter(({ cwd }) => existsSync(cwd))
      .map(({ sessionId, cwd, title, updatedAt }): PastSession => {
        return { id: sessionId, title: title ?? "", cwd: plainPath(cwd), updatedAt: Date.parse(updatedAt ?? "") || 0 };
      });
    return { past, next: nextCursor || undefined };
  }

  async #tell({ agent, capabilities, reads }: AgentConnection, sessionId: string, cwd: string) {
    const updates: SessionUpdate[] = [];
    this.#told.set(sessionId, updates);
    try {
      if (reads) {
        await agent.request(READ, { sessionId, cwd });
        // The session itself says how it is set once the agent opens it.
        return { updates, config: [] };
      }
      const loaded = await agent.request(methods.agent.session.load, { sessionId, cwd, mcpServers: [] });
      return { updates, config: configOf(loaded) };
    } finally {
      this.#told.delete(sessionId);
      if (!reads && capabilities.sessionCapabilities?.close)
        await agent.request(methods.agent.session.close, { sessionId }).catch(() => undefined);
    }
  }

  stop(): void {
    clearTimeout(this.#idle);
    this.#connection = undefined;
    this.#list = undefined;
    this.#process?.abort();
  }

  #run<T>(work: (connection: AgentConnection) => Promise<T>): Promise<T> {
    const done = this.#last.then(async () => {
      clearTimeout(this.#idle);
      try {
        return await work(await this.#connect());
      } finally {
        this.#idle = setTimeout(() => this.stop(), IDLE_MS);
      }
    });
    this.#last = done.catch(() => undefined);
    return done;
  }

  /** Reads on until `find` has what it wants, or there is no more. */
  async #until<T>(connection: AgentConnection, find: (past: PastSession[]) => T | undefined) {
    const list = (this.#list ??= { past: [], cursor: undefined, pages: 0, at: Date.now() });
    for (;;) {
      const found = find(list.past);
      if (found !== undefined || list.cursor === null || list.pages >= MOST_PAGES) return found;
      const { past, next } = await this.#page(connection, list.cursor);
      list.pages++;
      list.at = Date.now();
      list.cursor = next ?? null;
      list.past.push(...past);
    }
  }

  #connect(): Promise<AgentConnection> {
    if (this.#connection) return this.#connection;
    const process = new AbortController();
    const handlers: AgentHandlers = {
      onUpdate: (sessionId, update) => void this.#told.get(sessionId)?.push(update),
      onPermission: () => Promise.resolve({ outcome: { outcome: "cancelled" } }),
      onQuestion: () => Promise.resolve({ action: "cancel" }),
      onExit: () => {
        if (this.#connection === connecting) this.#connection = undefined;
      },
    };
    // Only now: see the session's `#start`.
    const connecting = import("./connection").then(({ connectAgent }) =>
      connectAgent(this.#program, homedir(), process.signal, handlers),
    );
    this.#process = process;
    this.#connection = connecting;
    connecting.catch(() => {
      if (this.#connection === connecting) this.#connection = undefined;
    });
    return connecting;
  }
}

/** The sessions the agents of this computer have, whoever started them. */
export class History {
  readonly #known: KnownAgents;
  readonly #agents = new Map<string, AgentHistory>();

  constructor(known: KnownAgents) {
    this.#known = known;
  }

  /** The last used first. `has`: Veynode has it already. */
  list(agent: string, query: string, limit: number, has: (id: string) => boolean) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return this.#of(agent).list(({ id, title, cwd }) => {
      const text = `${title} ${cwd}`.toLowerCase();
      return !has(id) && words.every((word) => text.includes(word));
    }, limit);
  }

  read(agent: string, id: string): Promise<Told> {
    return this.#of(agent).read(id);
  }

  page(agent: string, cursor?: string): ReturnType<AgentHistory["page"]> {
    return this.#of(agent).page(cursor);
  }

  updates(agent: string, id: string, cwd: string): Promise<SessionUpdate[]> {
    return this.#of(agent).updates(id, cwd);
  }

  close(): void {
    for (const agent of this.#agents.values()) agent.stop();
  }

  #of(id: string): AgentHistory {
    const program = this.#known.find(id);
    if (!program) throw new Error(`There is no agent called ${id}`);
    const history = this.#agents.get(id) ?? new AgentHistory(program);
    this.#agents.set(id, history);
    return history;
  }
}
