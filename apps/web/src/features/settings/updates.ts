import type { ByHand } from "@veynode/protocol"

/** Why a computer cannot update itself. */
export const whyByHand: Record<ByHand["why"], string> = {
  permission: "Veynode was installed there for all accounts, so yours may not change it.",
  terminal: "Veynode runs in a terminal there, and only you can start it in it again.",
  unknown: "Veynode was not installed there with npm or its install script.",
}
