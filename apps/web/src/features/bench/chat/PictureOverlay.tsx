import { useQueries, useQuery } from "@tanstack/react-query"
import { drawnOver, isUnsent, picturesOf, unsentPicturesOf } from "@veynode/chat"
import { attach, replaced } from "@veynode/chat/log"
import type { OverlayComponent } from "@veynode/navigation/react"
import { PictureViewer, type PictureViewerProps, Spinner } from "@veynode/ui"
import { type ComponentProps, useCallback, useMemo } from "react"

import { pictureQuery } from "../../../data/pictures"
import { usePlace } from "../../../data/node"
import { chatOf, unsent, useUnsent } from "../../../data/unsent"
import { useAppNavigator } from "../../../navigation"
import { srcOf } from "../file/FilePicture"
import { fileQuery } from "../queries"
import { useAll } from "../use-all"
import { useWritingIn } from "./use-editing"

/** Opens a picture of a chat, by its id there. The chat's element says in `data-chat` which one it is. */
export function useOpenPicture(chat: string): (id: string) => void {
  const navigator = useAppNavigator()
  return useCallback((id) => navigator.openOverlay("picture", { param: `${chat}:${id}` }), [navigator, chat])
}

type Props = ComponentProps<OverlayComponent>
type Pictures = Pick<PictureViewerProps, "pictures" | "empty" | "onAdd" | "marked">

const GONE = "This picture is not in the chat any more"

/** The pictures of a chat on the whole screen. The overlay is about `<chat>:<picture>`. */
export const PictureOverlay: OverlayComponent = (props) => {
  const [chat = "", id = ""] = (props.overlay.param ?? "").split(":")
  const own = { ...props, chat, id }
  return isUnsent(id) ? <Unsent {...own} /> : <Sent {...own} />
}

type Shown = Props & { chat: string; id: string }

function Sent(props: Shown) {
  const { all, ready } = useAll(props.chat, "pictures")
  const inChat = useMemo(() => picturesOf(all), [all])
  const shown = inChat.findIndex(({ id }) => id === props.id)
  // The two beside it come in with a swipe: the copy of the chat is enough for that.
  const near = inChat.slice(Math.max(0, shown - 1), shown + 2).filter(({ named }) => named)
  const copies = useQueries({ queries: near.map(({ named }) => pictureQuery(props.chat, named!, "copy")) })
  const named = inChat[shown]?.named
  const whole = useQuery({ ...pictureQuery(props.chat, named ?? { name: "" }, "whole"), enabled: !!named })
  const pictures = inChat.map((picture) => {
    const copy = copies[near.indexOf(picture)]
    if (!copy) return picture
    const own = picture === inChat[shown] ? whole : undefined
    const src = own?.data ?? copy.data
    return { ...picture, src: src ?? (copy.isError && (own?.isError ?? true) ? null : undefined), isCopy: !own?.data }
  })
  const writingIn = useWritingIn(props.chat)
  const add = (file: File, { x, y, width, height }: DOMRect) =>
    unsent.addMade(writingIn, file, { x, y, width, height, phone: "under" })
  return (
    <Viewer
      {...props}
      pictures={pictures}
      empty={ready ? GONE : <Spinner />}
      onAdd={add}
      marked={{ word: "Add to Context", take: (file, _, from) => add(file, from) }}
    />
  )
}

function Unsent(props: Shown) {
  const [{ attached }] = useUnsent(props.chat)
  const inComposer = useMemo(() => unsentPicturesOf(attached), [attached])
  // One that is only named comes from the chat's computer once it is shown.
  const path = inComposer.find(({ id }) => id === props.id)?.path
  const chat = chatOf(props.chat)
  const enabled = usePlace(chat).node.has(chat) && path !== undefined
  const { data, error } = useQuery({ ...fileQuery(chat, path ?? ""), enabled })
  const read = data?.kind === "picture" ? srcOf(data) : data || error ? null : undefined
  const pictures = inComposer.map((one) => (one.path !== undefined && one.path === path ? { ...one, src: read } : one))
  // It is in the message already: the one with the lines takes its place.
  const take = async (file: File, id: string) => {
    const drawn = drawnOver(attached, id, await attach(file))
    if (drawn) unsent.change(props.chat, (now) => replaced(now, ...drawn))
  }
  return <Viewer {...props} pictures={pictures} empty={GONE} marked={{ word: "Done", take }} />
}

function Viewer({ chat, id, pictures, empty, onAdd, marked, close, closing, onGone }: Shown & Pictures) {
  const navigator = useAppNavigator()
  return (
    <PictureViewer
      pictures={pictures}
      first={id}
      empty={empty}
      onAdd={onAdd}
      marked={marked}
      onTurn={(to) => navigator.openOverlay("picture", { param: `${chat}:${to}`, replace: true })}
      thumbOf={(of) =>
        document.querySelector<HTMLImageElement>(
          `[data-chat="${CSS.escape(chatOf(chat))}"] [data-picture="${CSS.escape(of)}"] img`,
        )
      }
      onClose={close}
      closing={closing}
      onGone={onGone}
    />
  )
}
