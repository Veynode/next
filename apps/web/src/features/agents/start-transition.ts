import { flushSync } from "react-dom"

/**
 * From the page where a chat is started to the chat: the composer goes down to its place and the first
 * message rises out of it (app.css, "Starting a chat"). `change` shows the chat. A browser without view
 * transitions shows it at once.
 */
export function startTransition(change: () => void): void {
  if (!("startViewTransition" in document)) return change()
  const root = document.documentElement
  root.dataset.starting = ""
  const done = () => delete root.dataset.starting
  const transition = document.startViewTransition(() => flushSync(change))
  // The browser may skip the movement (a hidden tab); the chat is shown all the same.
  transition.ready.catch(() => {})
  transition.finished.then(done, done)
}
