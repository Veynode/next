import { Badge, Popover, PopoverContent, PopoverTrigger } from "@veynode/ui"
import type { ReactNode } from "react"

/** What is wrong with the thing of a row, in two or three words, and why, or what to do about it, when that is pressed. */
export function Problem({ reason, children }: { reason: ReactNode; children: string }) {
  return (
    <Popover>
      <PopoverTrigger
        data-tone="attention"
        render={
          <Badge
            render={<button type="button" />}
            className="relative cursor-pointer overflow-visible after:absolute after:-inset-[11px]"
          />
        }
      >
        {children}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto max-w-72 px-3 py-2 text-sm wrap-anywhere whitespace-pre-wrap">
        <p>{reason}</p>
      </PopoverContent>
    </Popover>
  )
}
