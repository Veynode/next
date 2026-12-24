import type { AgentInfo } from "@veynode/protocol"

/** Veynode knows it by itself. The public registry's list is without these. */
export const isKnown = ({ added }: AgentInfo): boolean => added === undefined

const MAKERS: Record<string, string> = {
  claude: "Anthropic",
  codex: "OpenAI",
  opencode: "Anomaly",
  antigravity: "Google",
}

export const makerOf = (agent: string): string => MAKERS[agent] ?? ""
