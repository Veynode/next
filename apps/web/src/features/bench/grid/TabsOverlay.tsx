import { type OverlayComponent, useMode, useStackState } from "@veynode/navigation/react"
import { type ComponentProps, useEffect, useRef, useState } from "react"

import { useAppNavigator } from "../../../navigation"
import { paramOf } from "../tab-menu"
import { useGlobalTabs } from "../use-global"
import { useBenchTabs } from "../use-tabs"
import { type GridTab, TabGrid } from "./TabGrid"

type Props = ComponentProps<OverlayComponent>

/** The tabs of a chat as cards, on a phone. The overlay is about the chat, or about none: then they are those of Global. */
export const TabsOverlay: OverlayComponent = (props) =>
  props.overlay.param === undefined ? <OfGlobal {...props} /> : <OfChat {...props} sessionId={props.overlay.param} />

function OfGlobal(props: Props) {
  const { tabs, front, ...global } = useGlobalTabs()
  return (
    <Grid
      {...props}
      tabs={tabs}
      front={front?.key}
      onSelect={global.select}
      onClose={(key) => global.closeInGrid([key])}
      onMove={global.move}
      onNew={global.addBlank}
    />
  )
}

function OfChat({ sessionId, ...props }: Props & { sessionId: string }) {
  const { tabs, front, ...bench } = useBenchTabs(sessionId)
  const keyOf = (id: string) => paramOf(sessionId, id)
  const idOf = (key: string) => key.slice(sessionId.length + 1)
  return (
    <Grid
      {...props}
      tabs={tabs.map((tab) => ({ key: keyOf(tab.id), sessionId, tab }))}
      front={front && keyOf(front.id)}
      onSelect={(key) => bench.select(key === undefined ? undefined : idOf(key))}
      onClose={(key) => bench.closeInGrid([idOf(key)])}
      onMove={(key, to) => bench.move(idOf(key), to)}
      onNew={() => bench.open({ kind: "blank" })}
    />
  )
}

/** The page under it stays at its tab until the grid is left, whichever way: then it goes to the one that was chosen. */
function Grid({
  overlay,
  close,
  closing,
  onGone,
  tabs,
  front,
  onSelect,
  onNew,
  ...grid
}: Props & {
  tabs: GridTab[]
  front: string | undefined
  /** Without one: the page is a blank one. */
  onSelect: (key: string | undefined) => void
  onClose: (key: string) => void
  onMove: (key: string, to: number) => void
  onNew: () => void
}) {
  const navigator = useAppNavigator()
  const { overlays } = useStackState()
  const phone = useMode() === "stack"
  const [chosen, setChosen] = useState<string>()
  /** Where the current one stood, for when it is closed: the next one takes its place. */
  const at = useRef(0)
  const place = [chosen, front].map((key) => tabs.findIndex((tab) => tab.key === key)).find((index) => index >= 0)
  const current = tabs[place ?? Math.min(at.current, tabs.length - 1)]?.key
  useEffect(() => {
    if (place !== undefined) at.current = place
  }, [place])

  const isLeft = useRef(false)
  useEffect(() => {
    if (!closing) return void (isLeft.current = false)
    if (isLeft.current) return
    isLeft.current = true
    if (current !== front) onSelect(current)
  }, [closing, current, front, onSelect])
  // After a reload the node has yet to tell which there are.
  const [isTold, setIsTold] = useState(tabs.length > 0)
  if (!isTold && tabs.length > 0) setIsTold(true)
  // A wide window has them in a row, and without any there is nothing to choose from.
  const isOver = !phone || (isTold && tabs.length === 0)
  useEffect(() => {
    if (isOver && !closing) close()
  }, [isOver, closing, close])

  return (
    <TabGrid
      {...grid}
      tabs={tabs}
      current={current}
      isTop={overlays.at(-1)?.key === overlay.key}
      closing={closing}
      onSelect={(key) => {
        setChosen(key)
        close()
      }}
      onMenu={(key) => {
        if (navigator.getState().overlays.at(-1)?.key === overlay.key) navigator.openOverlay("tab", { param: key })
      }}
      onNew={() => {
        close()
        onNew()
      }}
      onLeave={close}
      onGone={onGone}
    />
  )
}
