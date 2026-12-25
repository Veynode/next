import { useMutation } from "@tanstack/react-query"
import { Link } from "@veynode/navigation/react"
import { Spinner } from "@veynode/ui"

import { AppIcon } from "../../shell/AppIcon"
import { useOpenTabThere } from "../../shell/server-sign-in"
import { paramOf } from "../bench/tab-menu"
import { useBringGlobalTab, useGlobalHref } from "../bench/use-global"
import { keyOf, type Offered } from "./offered"

/** The Apps of all computers. Each opens in a tab of Global. */
export function Apps({ apps }: { apps: Offered[] }) {
  return (
    <ul data-slot="overview-apps" aria-label="Apps">
      {apps.map((app) => (
        <li key={keyOf(app)}>
          <App {...app} />
        </li>
      ))}
    </ul>
  )
}

/** One that has its tab leads there. */
function App({ place, server, tool, title, detail }: Offered) {
  const hrefOf = useGlobalHref()
  const bring = useBringGlobalTab()
  const { session, bench } = place.view.global ?? {}
  const opening = useMutation({
    mutationFn: useOpenTabThere(),
    onMutate: ({ sessionId }) => bring(sessionId),
    onSuccess: (id, _params, bringIt) => bringIt(id),
  })
  const tab = bench?.tabs.find(
    (one) => one.kind === "app" && one.server === server && one.of === undefined && one.title === title,
  )
  const inside = (
    <>
      <div data-opening={opening.isPending ? "" : undefined}>
        <AppIcon place={place} server={server} size={52} />
        {opening.isPending && <Spinner />}
      </div>
      <span>{title}</span>
      {detail !== undefined && <span data-part="detail">{detail}</span>}
    </>
  )
  if (session && tab) return <Link to={hrefOf(paramOf(session.id, tab.id))}>{inside}</Link>
  return (
    <button
      type="button"
      onClick={() =>
        session && !opening.isPending && opening.mutate({ sessionId: session.id, kind: "entry", server, tool })
      }
    >
      {inside}
    </button>
  )
}
