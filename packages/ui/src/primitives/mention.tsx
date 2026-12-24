import type { ReactNode } from "react"

/** A name after an @, with the icon of what it is in the place of the sign. It is as wide as the plain words. */
export const Mention = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <span data-slot="mention">
    <span data-slot="mention-sign">
      @<span data-slot="mention-icon">{icon}</span>
    </span>
    {children}
  </span>
)
