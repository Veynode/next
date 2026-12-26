import { useMutation, useQuery } from "@tanstack/react-query"
import { Button, Spinner, Switch } from "@veynode/ui"
import { useAtom } from "jotai"
import { BellIcon, CircleCheckIcon } from "lucide-react"

import { BravePushOff } from "../../data/push"
import { windowBridge } from "../../data/web"
import { useAppNavigator } from "../../navigation"
import { installWay } from "../../shell/install"
import { allowNotices, endNotices, letHere, noNotices, noticesAtom } from "../../shell/notices"
import { Row, Rows } from "./Rows"

/** What this browser tells the person of while they do not look at Veynode. */
export function Notifications() {
  const navigator = useAppNavigator()
  const [wanted, setWanted] = useAtom(noticesAtom)
  const isWindow = windowBridge() !== undefined
  // The person allows it in the settings of the system, and comes back.
  const allowed = useQuery({
    queryKey: ["notices-let"],
    networkMode: "always",
    queryFn: () => letHere(false),
    enabled: isWindow,
    staleTime: 0,
    refetchOnWindowFocus: "always",
  })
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
      return wanted === "off" ? "all" : wanted
    },
    onSuccess: setWanted,
    onSettled: () => void allowed.refetch(),
  })
  const isRefused = isWindow && allowed.data === "denied"
  const [problem, reason] =
    noNotices() ??
    (isRefused ? ["Blocked", "Allow them in System Settings, Notifications, Veynode. Then come back here."] : [])
  // An iPhone has them only for an app.
  const isAppFirst = problem !== undefined && installWay() === "ios"
  const isOn = wanted !== "off" && !problem
  return (
    <div className="flex flex-col gap-4">
      <Rows>
        <Row
          icon={<BellIcon />}
          name="On this device"
          detail={
            isAppFirst
              ? "Install Veynode first"
              : isWindow && turn.isPending && turn.variables
                ? "Choose Allow under Options, where your computer asks"
                : "When an agent waits for you"
          }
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
