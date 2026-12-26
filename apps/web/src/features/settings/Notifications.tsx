import { useMutation } from "@tanstack/react-query"
import { Button, Spinner, Switch } from "@veynode/ui"
import { useAtom } from "jotai"
import { BellIcon, CircleCheckIcon } from "lucide-react"

import { BravePushOff } from "../../data/push"
import { useAppNavigator } from "../../navigation"
import { installWay } from "../../shell/install"
import { allowNotices, endNotices, noNotices, noticesAtom } from "../../shell/notices"
import { Row, Rows } from "./Rows"

/** What this browser tells the person of while they do not look at Veynode. */
export function Notifications() {
  const navigator = useAppNavigator()
  const [wanted, setWanted] = useAtom(noticesAtom)
  const turn = useMutation({
    networkMode: "always",
    mutationFn: async (on: boolean) => {
      if (!on) {
        await endNotices()
        return "off"
      }
      try {
        await allowNotices()
      } catch (error) {
        if (!(error instanceof BravePushOff)) throw error
        // Too much to do for a toast.
        navigator.openOverlay("brave-push")
        return "off"
      }
      return "all"
    },
    onSuccess: setWanted,
  })
  const [problem, reason] = noNotices() ?? []
  // An iPhone has them only for an app.
  const isAppFirst = problem !== undefined && installWay() === "ios"
  const isOn = wanted !== "off" && !problem
  return (
    <div className="flex flex-col gap-4">
      <Rows>
        <Row
          icon={<BellIcon />}
          name="On this device"
          detail={isAppFirst ? "Install Veynode first" : "When an agent waits for you"}
          value={turn.isPending && <Spinner className="size-3.5" />}
          problem={!isAppFirst && problem}
          reason={reason}
        >
          {isAppFirst && (
            <Button size="sm" variant="outline" onClick={() => navigator.openOverlay("install")}>
              Show how
            </Button>
          )}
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
    </div>
  )
}
