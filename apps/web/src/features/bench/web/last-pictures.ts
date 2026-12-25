/** So many tabs, some 100 KB each. */
const MOST = 6

/** `of`: how large the page was. */
type Last = { picture: string; of: string }
/** How the page of a tab looked when it was last left on this device, the latest last. In memory only. */
const lasts = new Map<string, Last>()

function drop(tabId: string) {
  const last = lasts.get(tabId)
  if (last) URL.revokeObjectURL(last.picture)
  lasts.delete(tabId)
}

export async function keepLast(tabId: string, of: string, copy: Promise<Blob | undefined>): Promise<void> {
  const blob = await copy.catch(() => undefined)
  if (!blob) return
  drop(tabId)
  lasts.set(tabId, { picture: URL.createObjectURL(blob), of })
  const [oldest] = lasts.keys()
  if (lasts.size > MOST && oldest !== undefined) drop(oldest)
}

/** Undefined too when the page has another size now: it would jump once the first picture comes. */
export function lastOf(tabId: string, of: string): string | undefined {
  const last = lasts.get(tabId)
  return last?.of === of ? last.picture : undefined
}
