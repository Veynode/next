import { useMutation } from "@tanstack/react-query"
import { Button, Progress, Sticker } from "@veynode/ui"

import type { Place } from "../../../data/nodes"
import { nodeMutation } from "../../../data/queries"

/** The computer has nothing that could show a web page: it gets it here. */
export function NoBrowser({ place: { node, name, view } }: { place: Place }) {
  const install = useMutation(nodeMutation("web/install", node))
  const { coming, bytes = 0 } = view.webEngines?.own ?? {}
  const isComing = coming !== undefined || install.isPending
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-[var(--stack-inset-bottom,0px)] text-center">
      <Sticker kind="globe" size={56} />
      <div className="flex max-w-sm flex-col gap-1.5">
        <h2 className="font-medium">{name} has no browser that can show pages here</h2>
        <p className="text-sm text-muted-foreground">
          {isComing
            ? `Getting Veynode's own: ${Math.round((bytes * (coming ?? 0)) / 1e6)} of ${Math.round(bytes / 1e6)} MB.`
            : `Veynode can get one of its own, ${Math.round(bytes / 1e6)} MB. Or install Chrome, Edge or Brave there.`}
        </p>
      </div>
      {isComing ? (
        <Progress aria-label="Installing" value={Math.round((coming ?? 0) * 100)} className="w-56" />
      ) : (
        <Button onClick={() => install.mutate({})}>Install</Button>
      )}
    </div>
  )
}
