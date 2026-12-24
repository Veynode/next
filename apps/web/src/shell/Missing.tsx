import { DialogHeader, DialogTitle } from "@veynode/ui"

/** A dialog about something that is not there: why. */
export const Missing = ({ children }: { children: string }) => (
  <DialogHeader>
    <DialogTitle>{children}</DialogTitle>
  </DialogHeader>
)
