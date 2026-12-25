import { useEffect, useEffectEvent, useRef, useState } from "react"

import { FindBar as Bar } from "../../../shell/FindBar"
import type { Found } from "./find"
import type { LivePage } from "./page"
import { usePageView } from "./use-page"

const WAIT_MS = 150

/** Looks for words in the page. Opened anew it takes the keys again. */
export function FindBar({ page, asked, onClose }: { page: LivePage; asked: number; onClose: () => void }) {
  const [text, setText] = useState("")
  const [found, setFound] = useState<Found>()
  const { url, isLoading } = usePageView(page)
  const turn = useRef(0)
  const find = (step: number, text: string) => {
    const mine = ++turn.current
    void page.find(text, step).then(
      (found) => mine === turn.current && setFound(text.trim() ? found : undefined),
      () => {},
    )
  }
  const look = useEffectEvent(find)
  // Another page has none of the marks.
  useEffect(() => {
    if (isLoading) return
    const timer = setTimeout(() => look(0, text), WAIT_MS)
    return () => clearTimeout(timer)
  }, [text, url, isLoading])
  useEffect(() => () => void page.find("", 0).catch(() => {}), [page])
  return (
    <Bar
      label="Find in page"
      text={text}
      onText={setText}
      found={found}
      onStep={(by) => find(by, text)}
      onClose={onClose}
      asked={asked}
    />
  )
}
