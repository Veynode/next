import { Button, Notice, SidebarFooter } from "@veynode/ui"
import { useSetAtom } from "jotai"
import { XIcon } from "lucide-react"

import { MOVED_TO } from "../../data/hosted"
import { Logo } from "../../shell/Logo"
import { movedSeen } from "./moved-seen"

/** Under the list at the address before. Nobody is led away by themselves: at the new one they sign in again. */
export function MovedNotice({ isPhone }: { isPhone: boolean }) {
  const setSeen = useSetAtom(movedSeen)
  if (!MOVED_TO) return null
  const { host } = new URL(MOVED_TO)
  return (
    <SidebarFooter
      className={
        isPhone
          ? "flex-none px-2 pb-[calc(8px+var(--foot))]"
          : "flex-none px-2 pb-2 group-data-[collapsible=icon]:hidden"
      }
    >
      <Notice>
        {isPhone && <Logo size={28} />}
        {/* A sidebar has no room for the address itself. */}
        <span className="min-w-0 flex-1 truncate font-medium" title={host}>
          {isPhone ? `Now at ${host}` : "New address"}
        </span>
        <Button size="sm" variant="outline" onClick={() => window.open(MOVED_TO, "_blank", "noopener")}>
          Open
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          className="-mr-2 -ml-1.5"
          aria-label="Do not say this again"
          onClick={() => setSeen(true)}
        >
          <XIcon />
        </Button>
      </Notice>
    </SidebarFooter>
  )
}
