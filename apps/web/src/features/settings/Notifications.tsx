import { useMutation } from "@tanstack/react-query"
import { Spinner, Switch } from "@veynode/ui"
import { useAtom } from "jotai"
import { BellIcon, CircleCheckIcon } from "lucide-react"

import { useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { ComputerIcon } from "../../shell/ComputerIcon"
import { allowNotices, endNotices, knowsNotices, noNotices, noticesAtom } from "../../shell/notices"
import { Row, Rows } from "./Rows"

/** What this browser tells the person of while they do not look at Veynode. */
export function Notifications() {
  const [wanted, setWanted] = useAtom(noticesAtom)
  const { places } = useNodes()
  const turn = useMutation({
    networkMode: "always",
    mutationFn: async (on: boolean) => {
      if (on) await allowNotices()
      else await endNotices()
    },
    onSuccess: (_, on) => setWanted(on ? "all" : "off"),
  })
  const [problem, reason] = noNotices() ?? []
  const isOn = wanted !== "off" && !problem
  const older = places.filter((place) => place.view.status === "online" && !knowsNotices(place))
  return (
    <div className="flex flex-col gap-4">
      <Rows>
        <Row
          icon={<BellIcon />}
          name="On this device"
          detail="When an agent waits for you"
          value={turn.isPending && <Spinner className="size-3.5" />}
          problem={problem}
          reason={reason}
        >
          {!problem && (
            <Switch
              aria-label="Notifications on this device"
              checked={isOn}
              disabled={turn.isPending}
              onCheckedChange={(on) => turn.mutate(on)}
            />
          )}
        </Row>
        {isOn && (
          <Row icon={<CircleCheckIcon />} name="Also when it is done">
            <Switch
              aria-label="Also when an agent is done"
              checked={wanted === "all"}
              onCheckedChange={(on) => setWanted(on ? "all" : "waits")}
            />
          </Row>
        )}
      </Rows>
      <p className="px-3 text-sm text-muted-foreground">
        While you use Veynode on any device, no notification comes. What it says is encrypted on its way here.
      </p>
      {isOn && older.length > 0 && (
        <Rows>
          {older.map((place) => (
            <Row
              key={placeKey(place)}
              icon={<ComputerIcon place={place} size="row" />}
              name={place.name}
              problem="Older version"
              reason="Update Veynode there to hear of its chats."
            />
          ))}
        </Rows>
      )}
    </div>
  )
}
