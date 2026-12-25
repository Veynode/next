import { useQuery } from "@tanstack/react-query"
import { Button, Notice, SidebarFooter } from "@veynode/ui"
import { useAtomValue } from "jotai"
import { KeyRoundIcon } from "lucide-react"

import { useAppNavigator } from "../../navigation"
import { accountQuery, newRecoveryCode } from "../../shell/account"

/** Under the list, until the person says that they have their recovery code. On a gateway's page the gate asks instead. */
export function CodeNotice() {
  const navigator = useAppNavigator()
  const isShown = useAtomValue(newRecoveryCode) !== undefined
  const { data: account } = useQuery({ ...accountQuery, staleTime: Infinity, refetchOnWindowFocus: false })
  // Without an account there is nothing to save, unless it is not known yet because of the code.
  if (!account && !isShown) return null
  return (
    <SidebarFooter className="flex-none px-2 pb-2 group-data-[collapsible=icon]:hidden">
      <Notice>
        <KeyRoundIcon className="size-4 flex-none" />
        <span className="min-w-0 flex-1 truncate font-medium">Recovery code</span>
        <Button size="sm" variant="outline" onClick={() => navigator.openOverlay("settings", { param: "account" })}>
          Save it
        </Button>
      </Notice>
    </SidebarFooter>
  )
}
