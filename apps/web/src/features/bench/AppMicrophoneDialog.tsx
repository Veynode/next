import type { OverlayComponent } from "@veynode/navigation/react"
import { Button, DialogAnswers, DialogDescription, DialogHeader, DialogTitle } from "@veynode/ui"
import { useAtom } from "jotai"

import { appMicrophonesAtom, serverOf } from "../../shell/app-microphones"

/** Asks whether the Apps of an MCP server may use the microphone. `overlay.param`: its `microphoneKey`. */
export const AppMicrophoneDialog: OverlayComponent = ({ overlay: { param = "" }, close }) => {
  const [answers, setAnswers] = useAtom(appMicrophonesAtom)
  return (
    <>
      <DialogHeader>
        <DialogTitle className="line-clamp-2 leading-normal wrap-anywhere">
          Let “{serverOf(param)}” use the microphone?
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
