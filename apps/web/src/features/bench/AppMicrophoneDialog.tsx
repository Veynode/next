import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"
import { useAtom } from "jotai"

import { useNodes } from "../../data/node"
import { placeKey } from "../../data/nodes"
import { appMicrophonesAtom, serverOf } from "../../shell/app-microphones"

/** Asks whether the Apps of an MCP server may use the microphone. `overlay.param`: its `microphoneKey`. */
export const AppMicrophoneDialog: OverlayComponent = ({ overlay: { param = "" }, close }) => {
  const [answers, setAnswers] = useAtom(appMicrophonesAtom)
  const { places } = useNodes()
  // Another one may have a server of this name.
  const place = places.length > 1 ? places.find((one) => param.startsWith(`${placeKey(one)} `)) : undefined
  return (
    <>
      <DialogHeader>
        <DialogTitle className="line-clamp-2 wrap-anywhere">
          Let “{serverOf(param)}”{place && ` on ${place.name}`} use the microphone?
        </DialogTitle>
        <DialogDescription>
          Its App can listen while it is open. You can change this in Settings, under MCP servers.
        </DialogDescription>
      </DialogHeader>
      <DialogAnswers>
        <Button
          size="lg"
          onClick={() => {
            setAnswers({ ...answers, [param]: true })
            close()
          }}
        >
          Allow
        </Button>
      </DialogAnswers>
    </>
  )
}
