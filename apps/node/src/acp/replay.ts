import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { SessionEntry } from "@veynode/protocol";

import { withoutRepeats } from "./session-state";

/** How the session is, not what happened in it. */
const STATE = new Set<SessionUpdate["sessionUpdate"]>([
  "available_commands_update",
  "config_option_update",
  "current_mode_update",
  "usage_update",
  "session_info_update",
]);

/** The log of a session as an agent tells its history: the person's words are prompts, and a turn ends before the next. */
export function replayed(updates: SessionUpdate[]): SessionEntry[] {
  const entries: SessionEntry[] = [];
  let open: { id: string | null | undefined; prompt: Extract<SessionEntry, { type: "prompt" }> } | undefined;
  const endTurn = () => {
    if (entries.length > 0) entries.push({ type: "turn_end", stopReason: "end_turn" });
  };
  for (const update of updates) {
    if (STATE.has(update.sessionUpdate)) continue;
    if (update.sessionUpdate === "user_message_chunk") {
      // The parts of one prompt come one by one.
      if (open && open.id === update.messageId) open.prompt.content.push(update.content);
      else {
        endTurn();
        open = { id: update.messageId, prompt: { type: "prompt", content: [update.content] } };
        entries.push(open.prompt);
      }
      continue;
    }
    open = undefined;
    const news = withoutRepeats(update);
    if (news) entries.push({ type: "update", update: news });
  }
  endTurn();
  return entries;
}
