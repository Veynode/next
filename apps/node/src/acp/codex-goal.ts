import type { AnyMessage } from "@agentclientprotocol/sdk";

/**
 * How long Codex may rest between two turns for its goal: one begins right after the other. Without this the chat would
 * be over, with a notification, after each of them.
 */
const BETWEEN_MS = 3000;

type Meta = {
  codex?: { threadStatus?: { type?: string } };
  jetbrains?: { air?: { goal?: { status?: string } | null } };
};

/** What such a message says of Codex' work on a `/goal`: whether it has one to reach, or whether it works. */
export function goalNews(message: AnyMessage): { sessionId: string; hasGoal?: boolean; works?: boolean } | undefined {
  const { sessionId = "", update } = ("params" in message ? (message.params ?? {}) : {}) as {
    sessionId?: string;
    update?: { sessionUpdate?: unknown; _meta?: Meta | null };
  };
  if (update?.sessionUpdate !== "session_info_update") return undefined;
  const status = update._meta?.codex?.threadStatus;
  if (status) return { sessionId, works: status.type === "active" };
  const goal = update._meta?.jetbrains?.air?.goal;
  return goal === undefined ? undefined : { sessionId, hasGoal: goal?.status === "active" };
}

/**
 * Codex answers a `/goal` after its first turn and begins the next ones by itself. Its adapter only says that it works
 * again, so this tells of them as Claude Code's adapter does of such a turn (see claude-tasks.ts).
 */
export function withGoalTurns() {
  const sessions = new Map<string, { hasGoal: boolean; works: boolean; isOpen: boolean; rests?: Timer | undefined }>();
  return new TransformStream<AnyMessage, AnyMessage>({
    transform(message, controller) {
      controller.enqueue(message);
      const news = goalNews(message);
      if (!news) return;
      const { sessionId, ...now } = news;
      const session = Object.assign(sessions.get(sessionId) ?? { hasGoal: false, works: false, isOpen: false }, now);
      sessions.set(sessionId, session);
      clearTimeout(session.rests);
      const tell = (isOpen: boolean) => {
        if (session.isOpen === isOpen) return;
        session.isOpen = isOpen;
        const said = isOpen
          ? { sessionUpdate: "async_task_spawned", taskType: "turn" }
          : { sessionUpdate: "async_task_state_update", state: "completed" };
        const update = { ...said, asyncTaskId: `goal ${sessionId}` };
        controller.enqueue({ jsonrpc: "2.0", method: "session/update", params: { sessionId, update } });
      };
      // A turn that has reached the goal is still one until it ends.
      if (session.works) tell(session.isOpen || session.hasGoal);
      else if (!session.hasGoal) tell(false);
      else if (session.isOpen) session.rests = setTimeout(() => tell(false), BETWEEN_MS);
    },
    flush() {
      for (const { rests } of sessions.values()) clearTimeout(rests);
    },
  });
}
