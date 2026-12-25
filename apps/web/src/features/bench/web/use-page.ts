import type { TabSignIn } from "@veynode/protocol"
import { useCallback, useEffect, useEffectEvent, useState, useSyncExternalStore } from "react"

import { windowBridge } from "../../../data/web"
import type { NodeStore } from "../../../data/node"
import { pageHere } from "./here"
import { LivePage, type PageView } from "./page"

type Tab = { id: string; url: string; title?: string | undefined; signIn?: TabSignIn | undefined }

/**
 * The page of a tab, while it is seen: `isHere`, in this window itself, where it stays when the person looks at something
 * else, or from the session's computer. Each time `attempt` is another one it starts anew.
 */
export function useLivePage(
  node: NodeStore,
  sessionId: string,
  tab: Tab,
  { isHere, isSeen, attempt }: { isHere: boolean; isSeen: boolean; attempt: number },
): LivePage | undefined {
  const [page, setPage] = useState<LivePage>()
  const tabNow = useEffectEvent(() => tab)
  useEffect(() => {
    if (!isSeen) return
    if (isHere) {
      const one = pageHere(node, sessionId, tabNow())
      setPage(one)
      return
    }
    const one = new LivePage(node, sessionId, tabNow())
    setPage(one)
    void one.open()
    return () => one.close()
  }, [node, sessionId, tab.id, isHere, isSeen, attempt])
  return page
}

const never = () => () => {}
export function usePageView(page: LivePage): PageView
export function usePageView(page: LivePage | undefined): PageView | undefined
export function usePageView(page: LivePage | undefined): PageView | undefined {
  const read = useCallback(() => page?.view(), [page])
  return useSyncExternalStore(page?.subscribe ?? never, read, read)
}

/** Whether this window can show the pages of a computer itself: it is the one of `vn desktop`, and on that computer. */
export const showsPages = (isHere: boolean) => isHere && windowBridge() !== undefined
