import { useQuery } from "@tanstack/react-query"
import { type OverlayComponent, useMode } from "@veynode/navigation/react"
import type { Session } from "@veynode/protocol"
import { aboutChat, folded, marked, wordsIn } from "@veynode/protocol/search"
import { Button, DialogHeader, DialogScroll, DialogTitle, SearchInput, Spinner, whenOf } from "@veynode/ui"
import { heightSample, VirtualList } from "@veynode/virtual-list"
import { ArchiveIcon } from "lucide-react"
import { type PointerEvent, type ReactNode, useEffect, useState } from "react"

import { useNodes } from "../../data/node"
import { type Place, placeKey, tooOld } from "../../data/nodes"
import { useAppNavigator } from "../../navigation"
import { chosenLook, useRowChoice } from "../../shell/use-row-choice"
import { findAt } from "../bench/chat/finding"
import { computerName, NO_FOLDER, useWhere } from "./folder-name"
import { canSearch, searchedName, searchQuery } from "./queries"
import { SessionIcon } from "./SessionIcon"
import { useSessionLink } from "./session-link"
import { isArchived } from "./use-archive"

/** Until the person has stopped typing. */
const TYPING_MS = 150

/** `seq`: the entry of its log that a message in it began with. */
type Row = { id: string; session: Session; line: string; at: number; words: string; seq?: number | undefined }

/**
 * The chats of all computers with these words, archived ones too. Those whose title, folder, agent or last words have
 * them are there at once, and below them come those in which they were said. Each shows the place where they were said, as
 * soon as that is found, and opens there.
 */
export const SearchDialog: OverlayComponent = ({ close }) => {
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const where = useWhere()
  const phone = useMode() === "stack"
  const { places } = useNodes()
  const [text, setText] = useState("")
  const [settled, setSettled] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text.trim()), TYPING_MS)
    return () => clearTimeout(timer)
  }, [text])
  const words = wordsIn(text)
  const asked = isEnough(wordsIn(settled)) ? settled : ""
  const { data, isFetching, isPlaceholderData } = useQuery(searchQuery(places.filter(canSearch), asked))
  /** What is found is for other words, until the person has stopped and the first answer is here. */
  const isLast = settled !== text.trim() || isPlaceholderData
  const isShort = words.length > 0 && !isEnough(words)
  const goesOn = isEnough(words) && (isFetching || isLast)

  const chats = places.flatMap((place) => {
    const nameOf = new Map([...place.view.agents, ...place.view.removedAgents].map(({ id, name }) => [id, name]))
    return place.view.sessions.map((session) => ({
      session,
      about: aboutChat(session, nameOf.get(session.agent ?? "") ?? "", searchedName(place)),
    }))
  })
  const all = new Map(chats.map((chat) => [chat.session.id, chat]))
  const has = (about: string) => words.every((word) => about.includes(word))
  /** Whether a line that was found for other words fits these too. */
  const stillFits = (about: string | undefined, line: string) =>
    has(`${about}\n${line}`) && words.some((word) => line.includes(word))
  const said = new Map(
    (isEnough(words) ? (data?.found ?? []) : [])
      .filter((one) => !isLast || stillFits(all.get(one.sessionId)?.about, folded(one.text)))
      .map((one) => [one.sessionId, one]),
  )
  const known = chats
    .flatMap(({ session, about }): Row[] => {
      const { id, updatedAt: at } = session
      const isCalled = has(about)
      if (!isCalled && !has(`${about}\n${folded(session.said ?? "")}`)) return []
      const row = {
        id,
        session,
        line: isCalled ? where(session) || NO_FOLDER : session.said!,
        at,
        words: words.join(" "),
      }
      const found = said.get(id)
      return [found ? { ...row, line: found.text, at: found.at, seq: found.seq } : row]
    })
    .toSorted((a, b) => b.session.updatedAt - a.session.updatedAt)
  const isKnown = new Set(known.map(({ id }) => id))
  const rows = [
    ...known,
    ...[...said.values()].flatMap(({ sessionId: id, text: line, at, seq }): Row[] => {
      const session = all.get(id)?.session
      return session && !isKnown.has(id) ? [{ id, session, line, at, seq, words: words.join(" ") }] : []
    }),
  ]
  const notes = asked && isEnough(words) ? notesOn(places, data) : []

  const choose = ({ id, session, seq }: Row) => {
    if (seq !== undefined) findAt(session, text.trim(), seq, !phone)
    close()
    navigator.navigate(linkTo(id))
  }
  const { field, forget, chosen, point, list } = useRowChoice(
    "Chats",
    rows.map(({ id }) => id),
    (id) => choose(rows.find((row) => row.id === id)!),
  )
  return (
    <div className="flex min-h-0 flex-col gap-6">
      <DialogHeader>
        <DialogTitle>Search chats</DialogTitle>
      </DialogHeader>
      <SearchInput
        label="Title, folder or what was said"
        className="z-10"
        autoFocus={!phone}
        value={text}
        {...field}
        onChange={(event) => {
          setText(event.target.value)
          forget()
        }}
      />
      {/* It scrolls away behind the field. Other words start from the top. */}
      <DialogScroll
        key={text}
        data-tall=""
        className="-mt-11 scroll-pt-11 px-3 pt-11 max-md:flex-1 md:h-[min(28.75rem,50dvh+2.75rem)]"
      >
        <VirtualList
          {...list}
          items={rows.map((row) => ({ ...row, chosen: row.id === chosen }))}
          samples={samples}
          height={(_row, _width, by) => by.row}
        >
          {(row) => <FoundRow {...row} onPointerMove={point(row.id)} onClick={() => choose(row)} />}
        </VirtualList>
        <div
          role="status"
          className="flex flex-col items-center gap-1 px-3 py-3 text-center text-sm text-muted-foreground"
        >
          {goesOn && <Spinner aria-label="Searching" />}
          {isShort && settled === text.trim() && <p>Type one more letter to search what was said</p>}
          {!goesOn && !isShort && rows.length === 0 && <p>No chat matches</p>}
          {!goesOn && notes.map((note) => <p key={note}>{note}</p>)}
        </div>
      </DialogScroll>
    </div>
  )
}

/** A single letter is in every chat. In Chinese it is a word. */
const isEnough = (words: string[]) => words.some((word) => word.length > 1 || word > "\u2e80")

/** What was not searched, and why. */
function notesOn(places: Place[], data: { failed: string[]; more: boolean } | undefined): string[] {
  const only = (place: Place, why: string) => `${computerName(place)} ${why}. Only its titles were searched`
  return [
    ...(data?.more ? ["There are more. Another word finds fewer"] : []),
    ...places.flatMap((place) => {
      if (tooOld(place.view) === "computer" || (place.view.status === "online" && !canSearch(place)))
        return [only(place, "is out of date")]
      if (place.view.status !== "online") return [only(place, "is not connected")]
      return data?.failed.includes(placeKey(place)) ? [only(place, "did not answer")] : []
    }),
  ]
}

type FoundRowProps = Row & { chosen?: boolean; onPointerMove?: (event: PointerEvent) => void; onClick?: () => void }

function FoundRow({ session, line, at, words, chosen = false, onPointerMove, onClick }: FoundRowProps) {
  const all = words.split(" ")
  return (
    <Button
      data-wide
      variant="ghost"
      className={`h-14 w-full justify-start gap-2.5 px-3 text-left font-normal max-md:text-base ${chosenLook(chosen)}`}
      tabIndex={-1}
      onPointerMove={onPointerMove}
      onClick={onClick}
    >
      <SessionIcon session={session} size={20} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-medium">
            <Marked text={session.title} words={all} />
          </span>
          {isArchived(session) && <ArchiveIcon className="size-3.5 text-muted-foreground" aria-label="Archived" />}
          <span className="flex-none text-xs text-muted-foreground tabular-nums max-md:text-sm">{whenOf(at)}</span>
        </span>
        <span className="block truncate text-muted-foreground max-md:text-sm">
          <Marked text={line} words={all} />
        </span>
      </span>
    </Button>
  )
}

function Marked({ text, words }: { text: string; words: string[] }): ReactNode {
  return marked(text, words).map((piece, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-xs bg-primary/15 text-foreground">
        {piece}
      </mark>
    ) : (
      piece
    ),
  )
}

/** All rows are as high as this one. */
const samples = {
  row: heightSample(
    <FoundRow
      id=""
      session={{ id: "", title: "Sample", cwd: "", status: "idle", createdAt: 0, updatedAt: 0 }}
      line="Sample"
      at={0}
      words=""
    />,
  ),
}
