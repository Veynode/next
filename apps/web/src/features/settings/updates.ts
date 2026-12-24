import type { ByHand } from "@veynode/protocol"

import { type Place, tooOld } from "../../data/nodes"

/** Why a computer cannot update itself. */
export const whyByHand: Record<ByHand["why"], string> = {
  permission: "Veynode was installed there for all accounts, so yours may not change it.",
  terminal: "Veynode runs in a terminal there, and only you can start it in it again.",
  unknown: "Veynode was not installed there with npm or its install script.",
}

/** For one from before computers got their updates by themselves. */
export const ONCE_BY_HAND =
  "It cannot update itself yet. Once by hand there: npm install -g @veynode/cli, and then vn restart."

/** For the row of a computer whose Veynode this page cannot speak with: which of the two is too old, and what to do. */
export function otherVersion({ view }: Place): { problem: string; reason: string } | undefined {
  const which = tooOld(view)
  if (which === "computer")
    return {
      problem: "Older version",
      reason: view.update
        ? "Veynode there is too old for this page, and has to be updated."
        : `Veynode there is too old for this page. ${ONCE_BY_HAND}`,
    }
  return (
    which && {
      problem: "Newer version",
      reason:
        "This page is too old for Veynode there. Reload it. If it stays as it is, update the computer or the gateway it comes from.",
    }
  )
}
