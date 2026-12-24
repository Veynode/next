import { type FileLink, fileLink } from "@veynode/protocol"
import type { MouseEvent } from "react"

/** What the address of a link to a file begins with in an answer (`harden.ts` of @veynode/ui). After it is the file's own. */
const FILE = "#file="

/** An address from the root of the disk. Without it `/a` may be one of the project, as in a README. */
const ROOT = /^file:\/\/(?=\/)/

/** What a link to the file with this address has as its `href`: a browser that opens it by itself stays within the page. */
export const fileHref = (address: string): string => FILE + address

/**
 * For what is around Markdown: a link to a file opens that file, whichever key is held down, and with the wheel of the
 * mouse too, as no other tab could show it. One within the text has nowhere to go here.
 */
export function followLinks(onFile: (file: FileLink & { fromRoot: boolean }) => void) {
  const follow = (e: MouseEvent) => {
    const href = (e.target as Element).closest("a")?.getAttribute("href")
    // The right button is for the browser's own menu.
    if (!href || e.button === 2) return
    const address = href.startsWith(FILE) ? href.slice(FILE.length) : undefined
    const file = address === undefined ? undefined : fileLink(address.replace(ROOT, ""))
    if (!file && !href.startsWith("#")) return
    e.preventDefault()
    if (file) onFile({ ...file, fromRoot: ROOT.test(address!) })
  }
  return { onClickCapture: follow, onAuxClickCapture: follow }
}
