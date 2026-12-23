/**
 * The life of one piece of an agent's work (a tool call, an action waiting for approval).
 * The same states as the AI SDK's tool parts, written out here so the design system does not
 * depend on the AI SDK: a chat maps its own events onto them.
 */
export type ToolState =
  | "input-streaming"
  | "input-available"
  | "approval-requested"
  | "approval-responded"
  | "output-available"
  | "output-error"
  | "output-denied"

/** What the person answered when asked to approve. `undefined` until asked. */
export type ToolApproval = { id: string; approved?: boolean; reason?: string } | undefined
