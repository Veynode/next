import type { TimelineItem } from "@veynode/chat/log"
import { addressOf } from "@veynode/protocol"

/** What the words in the field of a blank page mean to a browser. */
export type Written = {
  url: string
  /** `sure`: nothing but an address. `maybe`: a file can be called so, too. `search`: words to look for on the web. */
  is: "sure" | "maybe" | "search"
}

export function writtenAs(words: string): Written | undefined {
  const said = words.trim()
  if (said === "") return undefined
  const url = addressOf(said)
  // Of the others a tab is not opened from here.
  if (!/^https?:/.test(url)) return undefined
  if (/^(https?:\/\/|:?\d{2,5}(\/|$)|localhost([:/]|$))/i.test(said)) return { url, is: "sure" }
  // Every address without a protocol has its host at its beginning; what is looked for has none.
  const isSearch = url.startsWith("https://www.google.com/search?") && !/^(www\.)?google\.com/i.test(said)
  return { url, is: isSearch ? "search" : "maybe" }
}

const LOCAL = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#][^\s<>"'`()[\]{}|\\*]*)?/gi

/** The pages on the computer itself that the agent spoke of, such as those of a dev server, the last one first. */
export function localPages(items: readonly TimelineItem[]): string[] {
  const pages = new Set<string>()
  for (const item of items) {
    if (item.kind !== "text") continue
    for (const [found] of item.text.matchAll(LOCAL)) {
      // What ends the sentence is not of the address.
      const address = found.replace(/[.,;:!?。，；：！？、]+$/, "")
      if (!URL.canParse(address)) continue
      const { href } = new URL(address)
      pages.delete(href)
      pages.add(href)
    }
  }
  return [...pages].reverse()
}

/**
 * What the words may mean, by its title and that of its computer, which is its detail. `beside`: only what is on a
 * computer that is called so. Whoever types that may as well mean a file.
 */
export function matching<T extends { title: string; detail?: string | undefined }>(
  all: T[],
  said: string,
): { called: T[]; beside: T[] } {
  const words = said.toLowerCase().split(/\s+/)
  const isCalled = ({ title }: T) => title.toLowerCase().includes(said.toLowerCase())
  const isMeant = ({ title, detail = "" }: T) => {
    const text = `${title} ${detail}`.toLowerCase()
    return words.every((word) => text.includes(word))
  }
  const isPartly = ({ title }: T) => words.some((word) => title.toLowerCase().includes(word))
  const others = all.filter((one) => !isCalled(one) && isMeant(one))
  return {
    called: [...all.filter(isCalled), ...others.filter(isPartly)],
    beside: others.filter((one) => !isPartly(one)),
  }
}
