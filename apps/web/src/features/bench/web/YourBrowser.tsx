import { LINK_PAGE } from "@veynode/protocol"
import { Button, Sticker, useCopy } from "@veynode/ui"
import type { ReactNode } from "react"

import { useAppNavigator } from "../../../navigation"
import { type Place, placeKey, showsDesktop } from "../../../data/nodes"

type Props = { place: Place; yours: string }

/** The person's own browser waits for them, on the computer where it is. */
export function YoursAsks({ place, yours }: Props) {
  return (
    <Said title={`${yours} asks whether Veynode may connect`} actions={<ShowScreen place={place} isMain />}>
      Allow it in {yours} on {place.isHere ? "this computer" : place.name}. It does not ask again until {yours} or
      Veynode is started anew there.
    </Said>
  )
}

/** It cannot be reached: the person lets other programs in there once. */
export function YoursOff({ place, yours, onRetry }: Props & { onRetry: () => void }) {
  const [copied, copy] = useCopy()
  const where = place.isHere ? "this computer" : place.name
  return (
    <Said
      title={`Veynode cannot reach your ${yours}`}
      actions={
        <>
          {/* The other one has its own clipboard. */}
          {place.isHere ? (
            <Button variant="outline" onClick={() => void copy(LINK_PAGE)}>
              {copied ? "Copied" : "Copy the address"}
            </Button>
          ) : (
            <ShowScreen place={place} />
          )}
          <Button onClick={onRetry}>Try again</Button>
        </>
      }
    >
      Open {yours} on {where}. If it is open, go to <span className="text-foreground">{LINK_PAGE}</span> in it and
      switch on “Allow remote debugging for this browser instance”. {yours} still asks you before Veynode connects.
    </Said>
  )
}

/** Where the person is, there may be no way to press anything on that computer but this. */
function ShowScreen({ place, isMain = false }: { place: Place; isMain?: boolean }) {
  const navigator = useAppNavigator()
  if (place.isHere || !showsDesktop(place)) return null
  return (
    <Button
      variant={isMain ? "default" : "outline"}
      onClick={() => navigator.to("/computers/$computerId", { computerId: placeKey(place) })}
    >
      Show its screen
    </Button>
  )
}

function Said({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-[var(--stack-inset-bottom,0px)] text-center">
      <Sticker kind="globe" size={56} />
      <div className="flex max-w-sm flex-col gap-1.5">
        <h2 className="font-medium">{title}</h2>
        <p className="text-sm wrap-anywhere text-muted-foreground">{children}</p>
      </div>
      <div className="flex gap-2">{actions}</div>
    </div>
  )
}
