import { Button, sharesFile, Spinner } from "@veynode/ui"
import { DownloadIcon, ShareIcon, XIcon } from "lucide-react"
import { useRef } from "react"

import { tell } from "../../../shell/tell"
import { Card } from "./Asks"
import { typeOfFile } from "./file-type"
import type { LivePage, PageDownload } from "./page"
import { usePageView } from "./use-page"

const part = (done: number, all: number | undefined) => (all ? `${Math.floor((done / all) * 100)}%` : "")
const sizeOf = (bytes: number) =>
  bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`

/** Over a page from elsewhere: it wants files of this device, and what it has the person keep. */
export function Files({ page }: { page: LivePage }) {
  const { chooser, giving, downloads } = usePageView(page)
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      {chooser && (
        <Card label="Choose a file" onCancel={() => page.dropChooser()}>
          <p className="px-1 text-sm">
            {giving === undefined
              ? `The page wants ${chooser.many ? "files" : "a file"} from this device`
              : `Sending, ${Math.floor(giving * 100)}%`}
          </p>
          <input
            ref={input}
            type="file"
            hidden
            multiple={chooser.many}
            accept={chooser.accept}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              if (files.length > 0) void page.give(files).catch(tell)
            }}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => page.dropChooser()}>
              Cancel
            </Button>
            {/* In the press itself: a browser opens its files only then. */}
            <Button disabled={giving !== undefined} onClick={() => input.current?.click()}>
              {giving === undefined ? "Choose" : <Spinner />}
            </Button>
          </div>
        </Card>
      )}
      {downloads.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-2 pb-[calc(8px+var(--page-foot,0px))]">
          {downloads.map((one) => (
            <Download key={one.id} page={page} download={one} />
          ))}
        </div>
      )}
    </>
  )
}

function Download({ page, download }: { page: LivePage; download: PageDownload }) {
  const { id, name, state, received, bytes, taken } = download
  const shares = state === "here" && sharesFile(name, typeOfFile(name))
  const isTaken = taken !== undefined
  const news =
    state === "coming" ? part(received, bytes) || sizeOf(received) : isTaken ? part(taken, bytes) : sizeOf(received)
  return (
    <div
      role="status"
      data-slot="panel"
      className="pointer-events-auto flex w-full max-w-md min-w-0 items-center gap-2 bg-popover p-1 pl-3 text-sm text-popover-foreground"
    >
      <span className="min-w-0 flex-1 truncate" title={name}>
        {name}
      </span>
      <span className="flex-none text-muted-foreground tabular-nums">{news}</span>
      {state === "coming" ? (
        <Spinner className="mx-2 size-4 flex-none" />
      ) : (
        <Button size="sm" variant="outline" disabled={isTaken} onClick={() => void page.keep(id).catch(tell)}>
          {isTaken ? <Spinner /> : shares ? <ShareIcon /> : <DownloadIcon />} {shares ? "Share" : "Save"}
        </Button>
      )}
      <Button variant="ghost" size="icon-sm" aria-label="Dismiss" title="Dismiss" onClick={() => page.dropFile(id)}>
        <XIcon />
      </Button>
    </div>
  )
}
