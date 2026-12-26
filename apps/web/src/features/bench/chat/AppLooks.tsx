import { AppIconContext, ComputerNameContext } from "@veynode/chat"
import type { ReactNode } from "react"

import { useNameOf } from "../../../data/node"
import { SessionAppIcon } from "../../../shell/AppIcon"

/** For the cards of Apps in what is drawn of a session: their icons, and what the computers are called that they are on. */
export function AppLooks({ sessionId, children }: { sessionId: string; children: ReactNode }) {
  const drawIcon = (server: string, size: number) => (
    <SessionAppIcon sessionId={sessionId} server={server} size={size} />
  )
  return (
    <AppIconContext value={drawIcon}>
      <ComputerNameContext value={useNameOf()}>{children}</ComputerNameContext>
    </AppIconContext>
  )
}
