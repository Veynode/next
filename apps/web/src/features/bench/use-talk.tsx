import { usePage } from "@veynode/navigation/react"
import { useRef } from "react"

/** The way from a tab to the conversation, where the words are that the tab has put into the composer. */
export function useTalk() {
  const { goBack } = usePage()
  const mark = useRef<HTMLSpanElement>(null)
  return {
    /** Goes into the tab. It is there only where the bench hides the conversation. */
    mark: <span ref={mark} className="absolute @min-[720px]:hidden" />,
    show: () => {
      if (mark.current && getComputedStyle(mark.current).display !== "none") goBack()
    },
  }
}
