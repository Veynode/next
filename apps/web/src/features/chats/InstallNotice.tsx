import { Button, Notice, SidebarFooter } from "@veynode/ui"
import { useSetAtom } from "jotai"
import { XIcon } from "lucide-react"
import { useState } from "react"

import { useAppNavigator } from "../../navigation"
import { installOffered, installWay } from "../../shell/install"
import { Logo } from "../../shell/Logo"

/** Over the foot of a phone's list, until the person has seen how, or does not want it. Settings, Appearance has the same. */
export function InstallNotice() {
  const navigator = useAppNavigator()
  const setOffered = useSetAtom(installOffered)
  const [way] = useState(installWay)
  // A narrow window on a computer is no phone.
  if (way !== "ios" && way !== "android") return null
  return (
    <SidebarFooter className="flex-none px-2 pb-[calc(8px+var(--foot))]">
      <Notice>
        <Logo size={28} />
        <span className="min-w-0 flex-1 truncate font-medium">On your Home Screen</span>
        <Button size="sm" variant="outline" onClick={() => navigator.openOverlay("install")}>
          Add
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          className="-mr-2 -ml-1.5"
          aria-label="Do not offer this"
          onClick={() => setOffered(true)}
        >
          <XIcon />
        </Button>
      </Notice>
    </SidebarFooter>
  )
}
