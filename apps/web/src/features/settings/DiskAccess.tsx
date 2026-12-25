import { useMutation, useQueries } from "@tanstack/react-query"
import type { DiskAccess as Access } from "@veynode/protocol"
import { Button } from "@veynode/ui"

import { useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { diskQuery } from "./queries"
import { Row, Rows, Section } from "./Rows"

/** On which Macs the agents and terminals get at every file, so that macOS does not ask for one folder after the other. */
export function DiskAccess() {
  const { places } = useNodes()
  const found = useQueries({ queries: places.map(diskQuery) })
  const macs = places.flatMap((place, at) => {
    const access = place.view.status === "online" && found[at]?.data
    return access ? [{ place, access }] : []
  })
  if (macs.length === 0) return null
  return (
    <Section name="Full Disk Access">
      <Rows>
        {macs.map(({ place, access }) => (
          <Mac key={placeKey(place)} place={place} access={access} />
        ))}
      </Rows>
      <p className="px-3 pt-1 text-sm text-muted-foreground">
        Without it, macOS asks before agents and terminals use your desktop, documents, downloads or an external disk.
        With it, every agent there can read all your files, your mail and messages too. Turn it off in System Settings,
        Privacy &amp; Security.
      </p>
    </Section>
  )
}

const HOW: Record<Access["state"], string> = {
  missing: "Off",
  restart: "On after a restart of Veynode: vn restart",
  allowed: "On",
}

function Mac({ place, access }: { place: Place; access: Access }) {
  const open = useMutation(nodeMutation("disk/settings", place.node))
  return (
    <Row icon={<ComputerIcon place={place} size="row" />} name={place.name} detail={HOW[access.state]}>
      {access.state === "missing" && (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Open the settings of ${place.name}`}
          onClick={() => open.mutate({})}
        >
          Open settings
        </Button>
      )}
    </Row>
  )
}
