import { type ClientContext, methods } from "@agentclientprotocol/sdk";
import type { ContextPart, ContextReport, SessionConfigOption } from "@veynode/protocol";

import type { SessionToRead } from "./agents";
import type { ClaudeTask } from "./claude-tasks";
import type { ClaudeTaskNews } from "./claude-workflow";
import { modelOf } from "./session-state";

/** Not in ACP: Claude's adapter passes on messages of Claude Code itself, those a session was opened for. */
export const CLAUDE_MESSAGE = "_claude/sdkMessage";

type Named = { tokens: number };
/** The part of Claude Code's own report that is used here (`SDKContextUsage` in its SDK). */
export type ClaudeContext = {
  total_tokens: number;
  raw_max_tokens: number;
  categories: { id?: string; name: string; tokens: number; kind: ContextPart["kind"] | "deferred" }[];
  mcp_tools: (Named & { name: string })[];
  memory_files: (Named & { path: string })[];
  agents: (Named & { agent_type: string })[];
  skills?: (Named & { name: string })[];
};
type Fork = { sessionId: string; configOptions?: SessionConfigOption[] | null };
export type ClaudeMessage = {
  sessionId: string;
  message: { context_usage?: ClaudeContext; tasks?: ClaudeTask[] } | ClaudeTaskNews;
};

/**
 * Asks Claude Code for its `/context` report. The answer to a command stays in the session, several thousand
 * tokens of it, so a copy of the session is asked, and removed again. No model reads any of this.
 */
export async function readClaudeContext(
  agent: ClientContext,
  { model, ...session }: SessionToRead,
  reports: Map<string, ClaudeContext>,
): Promise<ContextReport> {
  // Still a proposal in ACP, so not among its SDK's methods.
  const { sessionId, configOptions } = await agent.request<Fork>("session/fork", {
    ...session,
    mcpServers: [],
    _meta: { claudeCode: { emitRawSDKMessages: [{ type: "assistant" }] } },
  });
  try {
    // A copy starts with the usual model, and how much fits depends on the model.
    if (typeof model === "string" && model !== modelOf({ config: configOptions ?? [] }))
      await agent.request(methods.agent.session.setConfigOption, { sessionId, configId: "model", value: model });
    await agent.request(methods.agent.session.prompt, { sessionId, prompt: [{ type: "text", text: "/context" }] });
    const report = reports.get(sessionId);
    if (!report) throw new Error("Claude Code did not say what is in its context");
    return contextReport(report);
  } finally {
    reports.delete(sessionId);
    await agent
      .request(methods.agent.session.delete, { sessionId })
      .catch((error: unknown) => console.warn("The copy of a session was not removed:", error));
  }
}

export function contextReport(report: ClaudeContext): ContextReport {
  const items: Record<string, ContextPart["items"]> = {
    mcp_tools: report.mcp_tools,
    memory_files: report.memory_files.map(({ path, tokens }) => ({ name: path, tokens })),
    custom_agents: report.agents.map(({ agent_type, tokens }) => ({ name: agent_type, tokens })),
    skills: report.skills ?? [],
  };
  return {
    used: report.total_tokens,
    size: report.raw_max_tokens,
    // Deferred: tools the model can look up. They are not in the context.
    parts: report.categories.flatMap(({ id = "", name, tokens, kind }) =>
      kind === "deferred" || tokens === 0
        ? []
        : [
            {
              name,
              tokens,
              kind,
              items: (items[id] ?? [])
                .map((item) => ({ name: item.name, tokens: item.tokens }))
                .toSorted((a, b) => b.tokens - a.tokens),
            },
          ],
    ),
  };
}
