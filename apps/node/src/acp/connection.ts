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
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionUpdate,
} from "@agentclientprotocol/sdk";
import { MCP_MESSAGE_METHOD, type McpMessageParams, McpOverAcpProvider } from "@agentclientprotocol/sdk/unstable";
import type { BackgroundTask } from "@veynode/protocol";

import { version } from "../../package.json";
import { ended, endGroup, endProgram, OWN_GROUP } from "../programs";
import { type AgentProgram, checkAgent, environment } from "./agents";
import { bridged } from "./bridge";
import { CLAUDE_MESSAGE, type ClaudeContext, type ClaudeMessage } from "./claude-context";
import { TASKS, tasksOf, type Unlisted, withoutTaskUpdates } from "./claude-tasks";
import type { ClaudeTaskNews } from "./claude-workflow";
import { isEnding } from "./ending";
import { FAILURES, NotStarted } from "./failures";

/** What the agent says and asks while it works. */
export type AgentHandlers = {
  onUpdate: (sessionId: string, update: SessionUpdate) => void;
  onPermission: (request: RequestPermissionRequest) => Promise<RequestPermissionResponse>;
  onQuestion: (request: CreateElicitationRequest) => Promise<CreateElicitationResponse>;
  /** What it does in the background now, all of it. */
  onTasks?: (sessionId: string, tasks: BackgroundTask[]) => void;
  /** How one of them goes, or how it ended. */
  onTask?: (sessionId: string, news: ClaudeTaskNews) => void;
  /** How many more tasks it has. */
  onUnlisted?: (now: Unlisted) => void;
  /** The page on which the person signs in, which it opens itself in the browser here. */
  onSignInPage?: (url: string) => void;
  /** The process is gone, whoever ended it. */
  onExit: () => void;
};

/** One agent process with an ACP connection to it. */
export type AgentConnection = {
  agent: ClientContext;
  capabilities: NonNullable<InitializeResponse["agentCapabilities"]>;
  /** How the person can sign in to it. */
  signIns: AuthMethod[];
  /** Whether it takes a prompt into the turn that is running. */
  steers: boolean;
  /** Where it asks the MCP servers it gets from us. */
  provider: McpOverAcpProvider;
  /** What Claude Code said of its context, by session. */
  contexts: Map<string, ClaudeContext>;
  /** Whether it is over. */
  lost: () => boolean;
  /** The end of what it wrote to its error output, for when it ended without saying why. */
  lastWords: () => Promise<string>;
};

/** Not in ACP: CodeBuddy tells its page so. */
const SIGN_IN_PAGE = "_codebuddy.ai/authUrl";
const LAST_WORDS = 2000;
const LAST_WORDS_MS = 1000;
/** How long an agent has to end by itself. */
const GRACE_MS = 3000;
/** What Claude's adapter writes there at each start, and is no reason. */
const TIMES = /^\[session\/.*\n?/gm;

/**
 * The process ends when `signal` says so, whether it has answered by then or not. The signal's reason is "hangs" for an
 * agent that did not stop when it was told to.
 */
export async function connectAgent(
  program: AgentProgram,
  cwd: string,
  signal: AbortSignal,
  handlers: AgentHandlers,
): Promise<AgentConnection> {
  const { promise: over, reject } = Promise.withResolvers<never>();
  signal.addEventListener("abort", () => reject(new Error(`${program.name} was stopped`)), { once: true });
  // What it needs may have to come first, and nobody waits for that who has stopped it.
  const own = await Promise.race([over, checkAgent(program).then(() => program.env?.())]);
  signal.throwIfAborted();
  const child = Bun.spawn(program.command(), {
    cwd,
    env: { ...environment(), ...own },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    // It leads a group of its own, so that an agent that hangs can be ended with it.
    detached: OWN_GROUP,
  });

  let words = "";
  const listening = (async () => {
    const reader = child.stderr.pipeThrough(new TextDecoderStream()).getReader();
    for (let read = await reader.read(); !read.done; read = await reader.read())
      words = (words + read.value).slice(-LAST_WORDS);
  })();

  const input = new WritableStream<Uint8Array>({
    async write(chunk) {
      void child.stdin.write(chunk);
      await child.stdin.flush();
    },
    async close() {
      await child.stdin.end();
    },
  });
  const contexts = new Map<string, ClaudeContext>();
  const provider = new McpOverAcpProvider();
  const { writable, readable } = bridged(ndJsonStream(input, child.stdout), program.bridge ?? {});
  const connection = client({ name: "veynode" })
    .onNotification(methods.client.session.update, ({ params }) => handlers.onUpdate(params.sessionId, params.update))
    .onNotification(CLAUDE_MESSAGE, { parse: (params) => params as ClaudeMessage }, ({ params }) => {
      const { sessionId, message } = params;
      if ("task_id" in message) return handlers.onTask?.(sessionId, message);
      if (message.context_usage) contexts.set(sessionId, message.context_usage);
      if (message.tasks) handlers.onTasks?.(sessionId, tasksOf(message.tasks));
    })
    .onNotification(SIGN_IN_PAGE, { parse: (params) => params as { authUrl?: string } }, ({ params }) => {
      if (params.authUrl && /^https?:/.test(params.authUrl)) handlers.onSignInPage?.(params.authUrl);
    })
    .onRequest(methods.client.session.requestPermission, ({ params }) => handlers.onPermission(params))
    .onRequest(methods.client.elicitation.create, ({ params }) => handlers.onQuestion(params))
    .onRequest(MCP_MESSAGE_METHOD, { parse: (params) => params as McpMessageParams }, provider.handleRequest)
    .connect({ writable, readable: readable.pipeThrough(withoutTaskUpdates((now) => handlers.onUnlisted?.(now))) });

  const close = () => {
    connection.close();
    endProgram(child);
    // The adapter does end, and leaves behind an agent that listens to nobody. Only then: what a hook of the person's
    // started may be there to stay.
    if (signal.reason === "hangs") {
      const end = () => {
        process.off("exit", end);
        endGroup(child);
      };
      // The node may stop before that.
      process.once("exit", end);
      return void setTimeout(end, GRACE_MS);
    }
    isEnding(ended(child, GRACE_MS));
  };
  signal.addEventListener("abort", close, { once: true });
  // Either one ends the other.
  void child.exited.then(() => connection.close());
  void connection.closed.then(() => {
    endProgram(child);
    handlers.onExit();
  });
  // A process the agent started may still hold the output open.
  const lastWords = async () => {
    await Promise.race([listening.catch(() => undefined), Bun.sleep(LAST_WORDS_MS)]);
    return words.replace(TIMES, "").trim();
  };

  try {
    const { protocolVersion, agentCapabilities, authMethods, _meta } = await connection.agent.request(
      methods.agent.initialize,
      {
        protocolVersion: PROTOCOL_VERSION,
        clientInfo: { name: "veynode", title: "Veynode", version },
        // No `fs` and no `terminal`: the agent is on the same computer and uses its own.
        clientCapabilities: {
          elicitation: { form: {} },
          // The others are signed in to in their own program, as `signIn` says.
          ...(program.isAdded && { auth: { terminal: true } }),
          session: { compaction: {}, configOptions: { boolean: {} }, notices: {} },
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
    const lost = () => connection.signal.aborted;
    const { supported: steers = false } = (_meta?.steering ?? {}) as { supported?: boolean };
    const capabilities = agentCapabilities ?? {};
    const signIns = authMethods ?? [];
    return { agent: connection.agent, capabilities, signIns, steers, provider, contexts, lost, lastWords };
  } catch (error) {
    close();
    const said = await lastWords();
    throw said ? new NotStarted(`${program.name} did not start: ${said}`, { cause: error }) : error;
  }
}
