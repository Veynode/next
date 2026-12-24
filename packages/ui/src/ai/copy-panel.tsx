import type { ReactNode } from "react"

import { CopyButton } from "./copy-button"

type CopyPanelProps = {
  slot: string
  /** Its name, over it, with the button beside that. Without one the button is in its corner. */
  heading?: string | undefined
  /** What is copied. */
  content: string
  className?: string | undefined
  children: ReactNode
}

/** Text to read whole and to copy. */
export function CopyPanel({ slot, heading, content, className, children }: CopyPanelProps) {
  if (heading === undefined)
    return (
      <div data-slot={slot} className={className}>
        {children}
        <CopyButton content={content} />
      </div>
    )
  return (
    <section data-slot="named-panel">
      <header>
        <h3>{heading}</h3>
        <CopyButton content={content} />
      </header>
      <div data-slot={slot} className={className}>
        {children}
      </div>
    </section>
  )
}
