import { Button, Notice } from "@veynode/ui"
import { useAtomValue } from "jotai"

import type { Place } from "../../data/nodes"
import { endUpload, type Upload, uploadsAtom } from "./uploads"

function words(upload: Upload): string {
  if (upload.state === "failed") return `${upload.name} was not sent: ${upload.why}`
  if (upload.state === "done")
    return upload.of === 1 ? `${upload.name} is in ${upload.folder}` : `${upload.of} files are in ${upload.folder}`
  const which = upload.of === 1 ? "" : `${upload.number} of ${upload.of}, `
  return `Sending ${which}${upload.name}`
}

/** How far the files are that go to this computer. */
export function UploadRow({ place }: { place: Place }) {
  const upload = useAtomValue(uploadsAtom)[place.id ?? ""]
  if (!upload) return undefined
  const sends = upload.state === "sends"
  return (
    // Its words are the news, not each step of the number.
    <Notice
      role={undefined}
      className="relative mx-3 my-2 overflow-hidden sideways:absolute sideways:top-1 sideways:left-1/2 sideways:max-w-[60%] sideways:-translate-x-1/2 sideways:shadow-lg"
    >
      <span role="status" className="min-w-0 flex-1 truncate">
        {words(upload)}
      </span>
      {sends && <span className="flex-none text-muted-foreground tabular-nums">{Math.round(upload.part * 100)}%</span>}
      <Button size="sm" variant="outline" onClick={() => endUpload(place)}>
        {sends ? "Cancel" : "Close"}
      </Button>
      {sends && (
        <span
          aria-hidden
          className="absolute bottom-0 left-0 h-0.5 bg-primary transition-[width]"
          style={{ width: `${upload.part * 100}%` }}
        />
      )}
    </Notice>
  )
}
