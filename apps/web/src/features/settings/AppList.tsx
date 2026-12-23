import { useMutation } from "@tanstack/react-query"
import { DropdownMenuItem, Sticker } from "@veynode/ui"

import type { Place } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { PerComputer } from "./PerComputer"
import { Row, RowActions, Rows } from "./Rows"

/** The Apps that come with Veynode, on each computer. */
export const AppList = () => (
  <PerComputer>
    {(place) => (
      <Rows>
        <GitApp place={place} />
      </Rows>
    )}
  </PerComputer>
)

function GitApp({ place }: { place: Place }) {
  const installed = place.view.ownApps.git
  const set = useMutation(nodeMutation("own_app/set", place.node))
  return (
    <Row icon={<Sticker kind="git" size="row" />} name="Git" value={!installed && "Not installed"}>
      <RowActions of="Git">
        <DropdownMenuItem onClick={() => set.mutate({ app: "git", installed: !installed })}>
          {installed ? "Uninstall" : "Install"}
        </DropdownMenuItem>
      </RowActions>
    </Row>
  )
}
