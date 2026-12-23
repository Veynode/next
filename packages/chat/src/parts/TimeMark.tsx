import { Marker, MarkerContent } from "@veynode/ui"

/** The time above a message that comes after a pause. */
export function TimeMark({ children }: { children: string }) {
  return (
    <Marker variant="separator" className="pt-2 pb-5 text-sm">
      <MarkerContent>{children}</MarkerContent>
    </Marker>
  )
}
