import { useQuery } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { LONGEST_COPY } from "@veynode/protocol"
import {
  Button,
  DialogHeader,
  DialogTitle,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
} from "@veynode/ui"
import { useAtomValue } from "jotai"
import { ClipboardPasteIcon } from "lucide-react"
import { useState } from "react"

import { useWork } from "./Choice"
import { clipboardQuery } from "./queries"
import { openDesktopAtom, type OpenDesktop, PASTE, pressKeys } from "./shortcuts"

/** Text on its way between this device and the computer whose desktop is open under it. */
export const ClipboardDialog: OverlayComponent = ({ close }) => {
  const desktop = useAtomValue(openDesktopAtom)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{desktop ? "Clipboard" : "No desktop is open"}</DialogTitle>
      </DialogHeader>
      {desktop && (
        <Tabs defaultValue="to" className="gap-3">
          <TabsList className="w-full">
            <TabsTrigger value="to">To desktop</TabsTrigger>
            <TabsTrigger value="from">From desktop</TabsTrigger>
          </TabsList>
          <TabsContent value="to" keepMounted>
            <ToDesktop desktop={desktop} close={close} />
          </TabsContent>
          <TabsContent value="from">
            <FromDesktop desktop={desktop} close={close} />
          </TabsContent>
        </Tabs>
      )}
    </>
  )
}

type Props = { desktop: OpenDesktop; close: () => void }
/** As high as in the other tab, so that the dialog stays as it is. */
const FIELD = "h-36 field-sizing-fixed"

function ToDesktop({ desktop, close }: Props) {
  const [text, setText] = useState("")
  const { busy, act } = useWork(close)
  // Only fills the field: the person sees what they send.
  const reading = useWork(() => {})
  const send = async () => {
    if (text.length > LONGEST_COPY) throw new Error("This text is too long to send")
    await desktop.clipboard(text)
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Textarea
          aria-label="Text to send"
          placeholder="Text to send"
          className={FIELD}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
        {text === "" && (
          <Button
            variant="secondary"
            size="sm"
            className="absolute bottom-2.5 left-2.5"
            disabled={reading.busy}
            onClick={() =>
              // In the press itself: a browser gives the clipboard only then.
              reading.act(async () => {
                const copied = await navigator.clipboard.readText()
                if (!copied) throw new Error("There is no text to paste")
                setText(copied)
              })
            }
          >
            <ClipboardPasteIcon /> Paste
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          size="lg"
          variant="outline"
          disabled={busy || text === ""}
          onClick={() => act(async () => void (await send(), toast.done(`Copied on ${desktop.name}`)))}
        >
          Only copy there
        </Button>
        <Button
          size="lg"
          disabled={busy || text === ""}
          onClick={() => act(async () => void (await send(), pressKeys(PASTE[desktop.system], desktop.press)))}
        >
          Paste there
        </Button>
      </div>
    </div>
  )
}

function FromDesktop({ desktop, close }: Props) {
  const { data: text, error, isFetching, refetch } = useQuery(clipboardQuery(desktop))
  const { busy, act } = useWork(close)
  const words = error ? error.message : `There is no text in the clipboard of ${desktop.name}`
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Textarea
          readOnly
          aria-label={`What ${desktop.name} copied`}
          placeholder={isFetching ? "" : words}
          className={FIELD}
          value={text ?? ""}
        />
        {isFetching && <Spinner className="absolute inset-0 m-auto" />}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button size="lg" variant="outline" disabled={isFetching} onClick={() => void refetch()}>
          Read again
        </Button>
        <Button
          size="lg"
          disabled={busy || isFetching || !text}
          onClick={() =>
            act(async () => {
              await navigator.clipboard.writeText(text!)
              toast.done("Copied")
            })
          }
        >
          Copy
        </Button>
      </div>
    </div>
  )
}
