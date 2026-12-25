import { useMode, usePage } from "@veynode/navigation/react"
import type { BenchTab, Session, TabSignIn } from "@veynode/protocol"
import { Button } from "@veynode/ui"

import { usePlace } from "../../data/node"
import { useAppNavigator } from "../../navigation"
import { connected } from "../../shell/connected"
import { Empty } from "../../shell/Page"
import { takeCameFrom, useServerSignIn, whyNoSignIn } from "../../shell/server-sign-in"
import { tell } from "../../shell/tell"

/** The person signs in to an MCP server in this tab. Over its page while that goes on, and in its place after that. */
export function SignInTab({ session, tab, signIn }: { session: Session; tab: BenchTab; signIn: TabSignIn }) {
  const place = usePlace(session.id)
  const { goBack } = usePage()
  const phone = useMode() === "stack"
  const navigator = useAppNavigator()
  const again = useServerSignIn(place)
  const { server: name, is } = signIn
  const server = place.view.servers.find((one) => one.name === name)
  const leave = () => {
    if (!connected(place.node)) return
    place.node.closeTabs(session.id, [tab.id]).catch(tell)
    const from = takeCameFrom(tab.id)
    if (from !== undefined) navigator.navigate(from, { replace: true })
    else if (phone) goBack()
  }
  if (is === "going")
    return (
      <section data-slot="takeover-bar" aria-label={`Sign in to ${name}`} className="mx-3 my-2 flex-none">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="truncate text-sm font-semibold">Sign in to {name}</h3>
          <p className="text-sm text-muted-foreground">Agents do not see this page</p>
        </div>
        <Button variant="outline" onClick={leave}>
          Cancel
        </Button>
      </section>
    )
  return (
    <div role="status" className="flex flex-1 pb-[var(--stack-inset-bottom,0px)]">
      <Empty title={is === "done" ? `Signed in to ${name}` : `Not signed in to ${name}`}>
        <div className="flex gap-2">
          {is === "over" && server?.status === "sign_in" && whyNoSignIn(place) === undefined && (
            <Button busy={again.isPending} onClick={() => again.signIn(server)}>
              Sign in again
            </Button>
          )}
          <Button variant={is === "done" ? "default" : "outline"} onClick={leave}>
            {is === "done" ? "Done" : "Close"}
          </Button>
        </div>
      </Empty>
    </div>
  )
}
