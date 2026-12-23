import { useSetAtom } from "jotai"
import { useEffect, useState } from "react"

import { useNode } from "../data/node"
import { Logo } from "./Logo"
import { savedAtom, savedKey } from "./use-saved"

/** The app's script, as the document names it. The name is another one with every build. */
const SCRIPT = 'link[rel="modulepreload"]'

/** The script that last started here, which the browser therefore has. */
const scriptAtom = savedAtom("script", (saved) => (typeof saved === "string" ? saved : ""))

/** So long there is no logo when the browser should have the script. It may have thrown it away. */
const GRACE_MS = 1000

/** The logo's size. */
export const SPLASH_LOGO = 116

/**
 * Runs in the head, before anything is drawn: whether the browser has the script, and the logo is not needed. An app on
 * an iPhone's home screen starts with a picture of the logo (launch-image.tsx), which goes on here.
 */
export const readScript = `try{const root=document.documentElement
if(!navigator.standalone&&JSON.parse(localStorage.getItem("${savedKey("script")}"))===document.querySelector('${SCRIPT}').href){
root.dataset.hasScript=""
setTimeout(()=>delete root.dataset.hasScript,${GRACE_MS})}}catch{}`

/**
 * So long it waits for what the page shows, once the app has started. Then the page says itself what it waits for.
 * Without the logo only so long that no bars flash up.
 */
const WAIT_MS = { withLogo: 1500, without: 200 }

/** Only bars in the place of what is to come, or the page's own script is still on its way. */
const isWaiting = () => document.querySelector('[data-slot="skeleton"], [data-slot="waiting-page"]') !== null

/**
 * The logo, which the build writes into every document: it is there until the app has started and the page has what it
 * shows, and then makes way for it (app.css). When the browser has the script already, the page is there without it.
 * `started`: the page is drawn below it. `onGone`: nothing of it is seen any more.
 */
export function Splash({ started, onGone }: { started: boolean; onGone: () => void }) {
  const hasAnswer = useNode().status !== "connecting"
  const setScript = useSetAtom(scriptAtom)
  const [hasLogo, setHasLogo] = useState(true)
  const [isLate, setLate] = useState(false)
  const [leaves, setLeaves] = useState(false)
  useEffect(() => {
    if (!started) return
    const isShown = !("hasScript" in document.documentElement.dataset)
    setHasLogo(isShown)
    setScript(document.querySelector<HTMLLinkElement>(SCRIPT)?.href ?? "")
    const late = setTimeout(() => setLate(true), isShown ? WAIT_MS.withLogo : WAIT_MS.without)
    return () => clearTimeout(late)
  }, [started, setScript])
  useEffect(() => {
    if (!started || (!hasAnswer && !isLate)) return
    let after = 0
    let frame = requestAnimationFrame(function look() {
      if (!isLate && isWaiting()) frame = requestAnimationFrame(look)
      else if (!hasLogo) onGone()
      // Once that is drawn too: it takes long the first time, and would hold up what moves.
      else after = window.setTimeout(() => setLeaves(true))
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(after)
    }
  }, [started, hasAnswer, hasLogo, isLate, onGone])
  return (
    <div
      data-slot="splash"
      data-leaves={leaves || undefined}
      onAnimationEnd={(e) => void (e.target === e.currentTarget && onGone())}
    >
      {hasLogo && <Logo size={SPLASH_LOGO} />}
    </div>
  )
}
