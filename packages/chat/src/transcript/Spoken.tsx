import { useEffect, useState } from "react"

/** What was said is read by then, and is not found a second time by find in page. */
const HEARD_MS = 5000

/** Something that has come. `alert`: it is said at once, before what is being read. */
export type Said = { id: string; text: string; alert?: boolean | undefined }

/**
 * What a screen reader says as it comes. The rows cannot say it themselves: each one that is scrolled to would be news
 * again.
 */
export function Spoken({ status, news }: { status: string; news: Said[] }) {
  const [heard, setHeard] = useState<ReadonlySet<string>>(new Set())
  const fresh = news.filter(({ id }) => !heard.has(id))
  const ids = fresh.map(({ id }) => id).join("\n")
  useEffect(() => {
    if (!ids) return
    const timer = setTimeout(() => setHeard((before) => new Set([...before, ...ids.split("\n")])), HEARD_MS)
    return () => clearTimeout(timer)
  }, [ids])
  return (
    <div className="sr-only select-none">
      <span role="status">{status}</span>
      <div role="log">
        {fresh.map(({ id, text, alert }) => (
          <p key={id} role={alert ? "alert" : undefined}>
            {text}
          </p>
        ))}
      </div>
    </div>
  )
}
