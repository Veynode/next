import type { ContentBlock, Goal, SessionUpdate } from "@veynode/protocol";

export const GOAL_CONTROL = "_session/goal";

type Told = { objective?: string; status?: string; tokensUsed?: number; timeUsedSeconds?: number };
type Meta = {
  jetbrains?: { air?: { goal?: Told | null } };
  promptSuggestions?: { suggestions?: { text?: string }[] };
};

/** What such an update says of a `/goal`. Null: there is none any more. Undefined: nothing. */
export function goalIn({ _meta }: SessionUpdate): Goal | null | undefined {
  const goal = (_meta as Meta | null | undefined)?.jetbrains?.air?.goal;
  if (goal === undefined) return undefined;
  const { objective, status, tokensUsed, timeUsedSeconds: seconds } = goal ?? {};
  if (!objective || status === "complete") return null;
  return {
    objective,
    status: status === "paused" || status === "blocked" || status === "limited" ? status : "active",
    // Only Codex counts, and only Codex can pause.
    ...(seconds !== undefined && { canPause: true as const, seconds, tokens: tokensUsed }),
  };
}

/** What the agent thinks the person asks next. Null: nothing any more. Undefined: it says nothing of that. */
export function suggestionIn({ _meta }: SessionUpdate): string | null | undefined {
  const said = (_meta as Meta | null | undefined)?.promptSuggestions?.suggestions;
  return said && (said[0]?.text?.trim() || null);
}

/**
 * What became of a goal of Claude Code with a turn that ended. It goes on by itself until it has reached it and does not
 * say that it has, so a turn that ends well is the end of the goal. Stopped or failed, it still has the goal, and goes on
 * with it at the next prompt. Undefined: nothing new.
 */
export function goalAfter(
  goal: Goal | null | undefined,
  { asked, went, goesOn }: { asked: ContentBlock[]; went: "well" | "stopped" | "failed"; goesOn: boolean },
): Goal | null | undefined {
  if (!goal || goal.canPause) return undefined;
  if (went !== "well") return { ...goal, status: "paused" };
  // Another command says nothing of it, nor does `/goal` alone, which only asks for it.
  const [first] = asked;
  if (first?.type === "text" && /^\/(?!goal\s+\S)/.test(first.text)) return undefined;
  return goesOn ? undefined : null;
}
