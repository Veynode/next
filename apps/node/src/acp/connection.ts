import {
  type AuthMethod,
  client,
  type ClientContext,
  type CreateElicitationRequest,
  type CreateElicitationResponse,
  type InitializeResponse,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
  type PromptResponse,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionUpdate,
} from "@agentclientprotocol/sdk";
import { MCP_MESSAGE_METHOD, type McpMessageParams, McpOverAcpProvider } from "@agentclientprotocol/sdk/unstable";
import type { BackgroundTask, SignInPage } from "@veynode/protocol";

import { version } from "../../package.json";
import type { AgentKeeper } from "./agent-keeper";
import { startAgent } from "./agent-process";
import { type AgentProgram, checkAgent, environment } from "./agents";
import { bridged } from "./bridge";
import { CLAUDE_MESSAGE, type ClaudeContext, type ClaudeMessage } from "./claude-context";
import { TASKS, tasksOf, type Unlisted, withoutTaskUpdates } from "./claude-tasks";
import type { ClaudeTaskNews } from "./claude-workflow";
import { isEnding } from "./ending";
import { withGoalTurns } from "./codex-goal";
import { withElsewhere } from "./codex-shared";
import { FAILURES, NotStarted } from "./failures";
import { type Cursor, withoutCursors } from "./going-back";
import { Wire, type WireState } from "./wire";

/** What the agent says and asks while it works. */
export type AgentHandlers = {
  onUpdate: (sessionId: string, update: SessionUpdate) => void;
  /** A place in the session that it can go back to. */
  onCursor?: (sessionId: string, cursor: Cursor) => void;
  /** `signal`: it needs no answer any more. */
  onPermission: (request: RequestPermissionRequest, signal?: AbortSignal) => Promise<RequestPermissionResponse>;
  onQuestion: (request: CreateElicitationRequest, signal?: AbortSignal) => Promise<CreateElicitationResponse>;
  /** What it does in the background now, all of it. */
  onTasks?: (sessionId: string, tasks: BackgroundTask[]) => void;
  /** How one of them goes, or how it ended. */
  onTask?: (sessionId: string, news: ClaudeTaskNews) => void;
  /** How many more tasks it has. */
  onUnlisted?: (now: Unlisted) => void;
  /** The page on which the person signs in, which it opens itself in the browser here. */
  onSignInPage?: (page: SignInPage) => void;
  /** The process is gone, whoever ended it. */
  onExit: () => void;
};

/** Says where it can go back to, and does it. These are not in the stable part of ACP yet. */
const GOES_BACK: object = { cursors: {}, rewind: {} };

/** One agent process with an ACP connection to it. */
export type AgentConnection = {
  agent: ClientContext;
  capabilities: NonNullable<InitializeResponse["agentCapabilities"]>;
  /** How the person can sign in to it. */
  signIns: AuthMethod[];
  /** Whether it takes a prompt into the turn that is running. */
  steers: boolean;
  /** Whether it tells a session without opening it: nothing is written, and another program may be at work in it. */
  reads: boolean;
  /** Where it asks the MCP servers it gets from us. */
  provider: McpOverAcpProvider;
  /** What Claude Code said of its context, by session. */
  contexts: Map<string, ClaudeContext>;
  /** Whether it is over. */
  lost: () => boolean;
  /** The end of what it wrote to its error output, for when it ended without saying why. */
  lastWords: () => Promise<string>;
  /**
   * Leaves it to the next node, with what `state` then says, and answers with its key. Undefined when that cannot be. It
   * has to be closed after this.
   */
  hold: (state: () => unknown) => Promise<string | undefined>;
  /** Not there for an agent that has just been started. */
  taken: Taken | undefined;
};

/** What another node has left. */
export type Taken = {
  state: unknown;
  /** The end of the turn that the agent works on, if it does. */
  turn: Promise<PromptResponse>;
  /** What it said and asked meanwhile comes now. Resolves once it is known again what it does in the background. */
  go: () => Promise<void>;
};

/** `kept`: the key of one that another node has left. */
export type Keeping = { keeper: AgentKeeper; kept?: string | undefined };
type Held = { wire: WireState; session: unknown };

/** Not in ACP: CodeBuddy tells its page so. */
const SIGN_IN_PAGE = "_codebuddy.ai/authUrl";
/** Until all that has come from it is where it belongs. */
const SETTLE_MS = 50;

/**
 * The process ends when `signal` says so, whether it has answered by then or not. The signal's reason is "hangs" for an
 * agent that did not stop when it was told to.
 */
export async function connectAgent(
  program: AgentProgram,
  cwd: string,
  signal: AbortSignal,
  handlers: AgentHandlers,
  keeping?: Keeping,
): Promise<AgentConnection> {
  const { promise: over, reject } = Promise.withResolvers<never>();
  signal.addEventListener("abort", () => reject(new Error(`${program.name} was stopped`)), { once: true });
  const reaching = reachAgent(program, cwd, keeping);
  const { process, held } = await Promise.race([over, reaching]).catch((error: unknown) => {
    // It may be there all the same in a moment.
    if (signal.aborted) isEnding(reaching.then((late) => late.process.end()).catch(() => {}));
    throw error;
  });
  const wire = new Wire(ndJsonStream(process.input, process.output), held?.wire);
  const contexts = new Map<string, ClaudeContext>();
  const provider = new McpOverAcpProvider();
  const { writable, readable } = bridged(wire.stream, program.bridge ?? {});
  const connection = client({ name: "veynode" })
    .onNotification(methods.client.session.update, ({ params: { sessionId, update } }) => {
      handlers.onUpdate(sessionId, update);
    })
    .onNotification(CLAUDE_MESSAGE, { parse: (params) => params as ClaudeMessage }, ({ params }) => {
      const { sessionId, message } = params;
      if ("task_id" in message) return handlers.onTask?.(sessionId, message);
      if (message.context_usage) contexts.set(sessionId, message.context_usage);
      if (message.tasks) handlers.onTasks?.(sessionId, tasksOf(message.tasks));
    })
    .onNotification(SIGN_IN_PAGE, { parse: (params) => params as { authUrl?: string } }, ({ params }) => {
      if (params.authUrl && /^https?:/.test(params.authUrl)) handlers.onSignInPage?.({ url: params.authUrl });
    })
    .onRequest(methods.client.session.requestPermission, ({ params, signal }) => handlers.onPermission(params, signal))
    .onRequest(methods.client.elicitation.create, ({ params, signal }) => {
      if (params.mode !== "url" || !handlers.onSignInPage) return handlers.onQuestion(params, signal);
      const { url, message } = params;
      if (typeof url !== "string" || !/^https?:/.test(url)) return { action: "decline" };
      handlers.onSignInPage({ url, words: message });
      return { action: "accept" };
    })
    .onRequest(MCP_MESSAGE_METHOD, { parse: (params) => params as McpMessageParams }, provider.handleRequest)
    .connect({
      writable,
      readable: readable
        .pipeThrough(withElsewhere())
        .pipeThrough(withGoalTurns())
        .pipeThrough(withoutTaskUpdates((now) => handlers.onUnlisted?.(now)))
        .pipeThrough(withoutCursors((sessionId, cursor) => handlers.onCursor?.(sessionId, cursor))),
    });

  const close = () => {
    connection.close();
    isEnding(process.end(signal.reason === "hangs" ? "hangs" : undefined));
  };
  signal.addEventListener("abort", close, { once: true });
  // Either one ends the other.
  void process.exited.then(() => connection.close());
  void connection.closed.then(() => {
    void process.end();
    handlers.onExit();
  });
  const { lastWords } = process;

  const lost = () => connection.signal.aborted;
  async function hold(state: () => unknown): Promise<string | undefined> {
    if (!("hold" in process) || lost()) return undefined;
    wire.hold();
    await process.pause();
    await Bun.sleep(SETTLE_MS);
    const now = wire.state;
    if (!now) return undefined;
    await process.hold(JSON.stringify({ wire: now, session: state() } satisfies Held));
    return process.key;
  }

  try {
    const { protocolVersion, agentCapabilities, authMethods, _meta } = await connection.agent.request(
      methods.agent.initialize,
      {
        protocolVersion: PROTOCOL_VERSION,
        clientInfo: { name: "veynode", title: "Veynode", version },
        // No `fs` and no `terminal`: the agent is on the same computer and uses its own.
        clientCapabilities: {
          // Else some show neither the address of their page nor the code for it.
          elicitation: { form: {}, ...(handlers.onSignInPage && { url: {} }) },
          // The others are signed in to in their own program, as `signIn` says.
          ...(program.isAdded && { auth: { terminal: true } }),
          session: { compaction: {}, configOptions: { boolean: {} }, notices: {}, ...GOES_BACK },
          // Not in ACP, but what the adapters agreed on: a command's output comes with its tool call.
          _meta: {
            terminal_output: true,
            terminal_output_delta: true,
            jetbrains: { air: { version: 1, capabilities: [TASKS, FAILURES] } },
          },
        },
      },
    );
    if (protocolVersion !== PROTOCOL_VERSION)
      throw new Error(`${program.name} speaks version ${protocolVersion} of ACP, Veynode version ${PROTOCOL_VERSION}`);
    const { supported: steers = false } = (_meta?.steering ?? {}) as { supported?: boolean };
    const { supported: reads = false } = (_meta?.sessionRead ?? {}) as { supported?: boolean };
    const capabilities = agentCapabilities ?? {};
    const signIns = authMethods ?? [];
    const taken = held && {
      state: held.session,
      turn: wire.answerTo<PromptResponse>(methods.agent.session.prompt),
      go: () => {
        wire.replay();
        if ("go" in process) process.go();
        return Bun.sleep(SETTLE_MS);
      },
    };
    const { agent } = connection;
    return { agent, capabilities, signIns, steers, reads, provider, contexts, lost, lastWords, hold, taken };
  } catch (error) {
    close();
    const said = await lastWords();
    throw said ? new NotStarted(`${program.name} did not start: ${said}`, { cause: error }) : error;
  }
}

/** Its program: one that another node has left, or a new one. */
async function reachAgent(program: AgentProgram, cwd: string, keeping: Keeping | undefined) {
  if (keeping?.kept !== undefined) {
    const { process, state } = (await keeping.keeper.take(keeping.kept)) ?? {};
    if (!process) throw new Error(`${program.name} does not run any more`);
    return { process, held: JSON.parse(state!) as Held };
  }
  // What it needs may have to come first, and nobody waits for that who has stopped it.
  await checkAgent(program);
  // First: it gets what the command names.
  const own = await program.env?.();
  const start = { command: program.command(), cwd, env: { ...environment(), ...own } };
  if (!keeping) return { process: startAgent(start), held: undefined };
  const process = await keeping.keeper.start(start).catch((error: Error) => {
    console.warn(`${program.name} ends with this node:`, error.message);
    return startAgent(start);
  });
  return { process, held: undefined };
}
