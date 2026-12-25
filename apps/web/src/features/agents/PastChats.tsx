import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { PastSession, Results } from "@veynode/protocol"
import { Button, Spinner, dateOf } from "@veynode/ui"
import { heightSample, VirtualList } from "@veynode/virtual-list"
import { type PointerEvent, type ReactNode, useEffect, useState } from "react"

import { Disconnected } from "../../data/link"
import type { Place } from "../../data/nodes"
import { nodeMutation } from "../../data/queries"
import { useAppNavigator } from "../../navigation"
import { FolderIcon } from "../../shell/FolderIcon"
import { newsOf } from "../../shell/reach"
import { chosenLook, type useRowChoice } from "../../shell/use-row-choice"
import { folderName } from "./folder-name"
import { historyFilter, historyQuery } from "./queries"
import { useSessionLink } from "./session-link"

/** Until the person has stopped typing. */
const TYPING_MS = 150

/** The chats an agent has from elsewhere, such as its own program in a terminal: the last used first. */
export function usePastChats(place: Place, agent: string, limit: number, query = "") {
  const [settled, setSettled] = useState(query)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query), query ? TYPING_MS : 0)
    return () => clearTimeout(timer)
  }, [query])
  const { data: found, error, isPaused, isPlaceholderData } = useQuery(historyQuery(place, agent, settled, limit))
  // It waits for the connection, and is asked with the next one.
  const waits = (isPaused && (!found || isPlaceholderData)) || error instanceof Disconnected
  return { found, error: waits ? (newsOf(place) ?? "Not connected") : error?.message }
}

/** One that is chosen becomes a chat here, and goes on. `onImported`: before its page comes. */
export function useImport(place: Place, agent: string, onImported: () => void) {
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const queries = useQueryClient()
  const bring = useMutation({
    ...nodeMutation("history/import", place.node),
    onSuccess: (_session, { id }) => {
      // It is a chat here now. A list that is shown again would still have it, until it is read.
      queries.setQueriesData<Results["history/list"]>(
        historyFilter(place, agent),
        (list) => list && { ...list, sessions: list.sessions.filter((one) => one.id !== id) },
      )
    },
  })
  const choose = (id: string) =>
    // Not in the options above: who has closed the list is not to be taken elsewhere.
    bring.mutate(
      { agent, id },
      {
        onSuccess: (session) => {
          onImported()
          navigator.navigate(linkTo(session.id))
        },
      },
    )
  return { choose, importing: bring.isPending ? bring.variables.id : undefined }
}

type PastChatsProps = Pick<ReturnType<typeof useRowChoice>, "chosen" | "point" | "list"> & {
  place: Place
  chats: PastSession[]
  /** The one that is on its way. */
  importing: string | undefined
  onChoose: (id: string) => void
  /** The person is close to the last one. */
  onNearEnd: () => void
}

export function PastChats({ place, chats, importing, onChoose, onNearEnd, chosen, point, list }: PastChatsProps) {
  return (
    <VirtualList
      {...list}
      // A row is drawn again only when its item is another one.
      items={chats.map((chat) => ({
        ...chat,
        importing: importing === chat.id,
        disabled: importing !== undefined,
        isChosen: chosen === chat.id,
      }))}
      samples={samples}
      height={(_chat, _width, by) => by.row}
      onNearEnd={onNearEnd}
    >
      {({ id, title, cwd, updatedAt, importing, disabled, isChosen }) => (
        <ChatRow
          icon={
            importing ? <Spinner className="size-5" /> : <FolderIcon place={place} path={cwd} size={20} flat={false} />
          }
          title={title || "Untitled chat"}
          detail={folderName(cwd) + (updatedAt > 0 ? ` · ${dateOf(updatedAt)}` : "")}
          path={cwd}
          disabled={disabled}
          chosen={isChosen}
          onPointerMove={point(id)}
          onClick={() => onChoose(id)}
        />
      )}
    </VirtualList>
  )
}

type RowProps = {
  icon?: ReactNode
  title: string
  detail?: string
  path?: string
  disabled?: boolean
  /** Of a list with a field that has the keys: whether they are at it. */
  chosen?: boolean
  onPointerMove?: (event: PointerEvent) => void
  onClick?: () => void
}

/** A chat in a list to choose from. */
export function ChatRow({ icon, title, detail, path, disabled, chosen, onPointerMove, onClick }: RowProps) {
  return (
    <Button
      data-wide
      variant="ghost"
      className={`h-11 w-full justify-start gap-2.5 px-3 text-left max-md:text-base ${chosenLook(chosen)}`}
      tabIndex={chosen === undefined ? undefined : -1}
      disabled={disabled}
      onPointerMove={onPointerMove}
      onClick={onClick}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{title}</span>
      <span className="max-w-[45%] flex-none truncate font-normal text-muted-foreground max-md:text-sm" title={path}>
        {detail}
      </span>
    </Button>
  )
}

/** All rows are as high as this one. */
export const samples = { row: heightSample(<ChatRow title="Sample" />) }
