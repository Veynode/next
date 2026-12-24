/**
 * The Agent Client Protocol's own types, as its SDK declares them. Veynode does not translate them: what
 * an agent says travels to the browser as the agent said it, but for what no page reads. Types only, so nothing of the
 * SDK is loaded.
 */
export type {
  AvailableCommand,
  ContentBlock,
  ElicitationPropertySchema,
  ElicitationSchema,
  PermissionOption,
  PlanEntry,
  SessionConfigOption,
  SessionConfigSelectOption,
  SessionUpdate,
  StopReason,
  ToolCallContent,
  ToolCallLocation,
  ToolCallUpdate,
  ToolKind,
} from "@agentclientprotocol/sdk";
