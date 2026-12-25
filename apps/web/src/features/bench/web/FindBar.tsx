import { Button, Input } from "@veynode/ui"
import { ChevronDownIcon, ChevronUpIcon, XIcon } from "lucide-react"
import { useEffect, useEffectEvent, useRef, useState } from "react"

import type { Found } from "./find"
import type { LivePage } from "./page"
import { usePageView } from "./use-page"

const WAIT_MS = 150

/** Looks for words in the page. Opened anew it takes the keys again. */
export function FindBar({ page, asked, onClose }: { page: LivePage; asked: number; onClose: () => void }) {
  const [text, setText] = useState("")
  const [found, setFound] = useState<Found>()
  const field = useRef<HTMLInputElement>(null)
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
  useEffect(() => {
    field.current?.focus()
    field.current?.select()
  }, [asked])
  // Another page has none of the marks.
  useEffect(() => {
    if (isLoading) return
    const timer = setTimeout(() => look(0, text), WAIT_MS)
    return () => clearTimeout(timer)
  }, [text, url, isLoading])
  useEffect(() => () => void page.find("", 0).catch(() => {}), [page])
  const none = found?.count === 0
  return (
    <form
      role="search"
      className="flex h-10 flex-none items-center gap-1 border-b px-2 max-md:h-12"
      onSubmit={(e) => {
        e.preventDefault()
        find(1, text)
      }}
    >
      <Input
        ref={field}
        type="text"
        enterKeyHint="search"
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Find in page"
        placeholder="Find in page"
        data-filled=""
        className="flex-1 [--control:28px] md:text-xs max-md:[--control:36px]"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose()
          if (e.key !== "Enter" || !e.shiftKey) return
          e.preventDefault()
          find(-1, text)
        }}
      />
      <span role="status" className="min-w-14 px-1 text-center text-xs text-muted-foreground tabular-nums">
        {none ? "None" : found && `${found.at} of ${found.count}`}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="The one before"
        title="The one before"
        disabled={!found?.count}
        onClick={() => find(-1, text)}
      >
        <ChevronUpIcon />
      </Button>
      <Button type="submit" variant="ghost" size="icon-sm" aria-label="Next" title="Next" disabled={!found?.count}>
        <ChevronDownIcon />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" title="Close" onClick={onClose}>
        <XIcon />
      </Button>
    </form>
  )
}
