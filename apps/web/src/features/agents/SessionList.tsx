import type { Session } from "@veynode/protocol"
import { Link, useMode, useStackState } from "@veynode/navigation/react"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  DropdownMenuItem,
  Reorder,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  transitions,
  useSidebar,
  whenOf,
} from "@veynode/ui"
import { heightSample, VirtualList } from "@veynode/virtual-list"
import { useAtom } from "jotai"
import { ArchiveIcon, ChevronDownIcon, MousePointerClickIcon, PinIcon } from "lucide-react"
import { type KeyboardEvent, memo, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"

import { useNodes } from "../../data/node"
import type { Place } from "../../data/nodes"
import { isSession, useAppNavigator } from "../../navigation"
import { computerUsers } from "../../shell/computer-use"
import { FolderIcon } from "../../shell/FolderIcon"
import { later } from "../../shell/later"
import { NEW_CHAT_HERE, startIn } from "../../shell/new-chat"
import { RowMenu } from "../../shell/RowMenu"
import { useLift } from "../../shell/use-lift"
import { isIn, useDropZone } from "../bench/carry"
import { canTake } from "../bench/send-tab"
import { useSendTab } from "../bench/use-tabs"
import { FoldedFolders } from "./FoldedFolders"
import { AnswerButton } from "./AnswerButton"
import { AllowComputerUse } from "./AllowComputerUse"
import { type Folder, keyOf, type Mark, markIn, markOf, underIn } from "./folders"
import { CHAT_ROW, FOLDER_CHATS, FOLDER_ROW, ROW_ICON } from "./list-look"
import { byEnd, closedAtom, inOrder, movedTo, nested, orderAtom, reordered, unfoldedAtom } from "./order"
import { cameAt, nameOf, PINNED, pinnedOf } from "./pins"
import { SessionMenuItems } from "./SessionActions"
import { SessionIcon } from "./SessionIcon"
import { useSessionLink } from "./session-link"
import { StatusMark } from "./StatusMark"
import { StartedToggle } from "./StartedToggle"
import { TitleField } from "./TitleField"
import { isArchived } from "./use-archive"
import { useHop } from "./use-hop"

/** Out of sight, so nothing waits for it, and the list is there without it. */
const FirstTalk = later(
  async () => (await import("./FirstTalk").catch(() => ({ FirstTalk: () => null }))).FirstTalk,
  null,
)

/** A dropped row goes to its place in about 150ms, without swinging. */
const DROP = { bounceStiffness: 900, bounceDamping: 60 }

/** All chats are as high as this one. */
const samples = {
  chat: heightSample(
    <SidebarMenuSubItem data-chat-row className={CHAT_ROW} render={<div />}>
      <SidebarMenuSubButton render={<div />}>Sample</SidebarMenuSubButton>
    </SidebarMenuSubItem>,
  ),
}

/** The list of the folders, among those that can be put in order. The others are the chats of a folder, by its key. */
const FOLDERS = ""

/** What the rows do, each with the key of its list. It is one object for good, or every row would be drawn again. */
type Hands = {
  lift: (list: string) => void
  /** The order of the folders while one is dragged. */
  order: (ids: string[]) => void
  /** Which place of its list a chat is dragged over. */
  over: (list: string, id: string, place: number) => void
  drop: (list: string, keep: boolean) => void
  /** One place up (-1) or down. */
  step: (list: string, id: string, by: number) => void
  /** Shows those that a chat began, or hides them. */
  unfold: (id: string) => void
}

/**
 * The agents' sessions on all computers, by the folder they work in. The newest folder comes first, and in it the chat that
 * was done last, until the person drags them into another order. Those that are pinned are together before all folders.
 */
export function SessionList() {
  const { places, sessions } = useNodes()
  const wide = useMode() !== "stack"
  const isFolded = useSidebar().state === "collapsed" && wide
  const open = useStackState().stack.find(isSession)?.params.sessionId
  const linkTo = useSessionLink()
  const [order, setOrder] = useAtom(orderAtom)
  const [closed, setClosed] = useAtom(closedAtom)
  const [unfolded, setUnfolded] = useAtom(unfoldedAtom)
  /** The list a row is dragged in, and its order meanwhile. It is kept once, when the row is dropped. */
  const [drag, setDrag] = useState<{ list: string; ids: string[] }>()
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)

  // Not passive, and there before the touch: a lifted row must keep the list from scrolling.
  useEffect(() => {
    const el = box.current
    const touch = (e: TouchEvent) => el?.querySelector("[data-lifted]") && e.cancelable && e.preventDefault()
    el?.addEventListener("touchmove", touch, { passive: false })
    return () => el?.removeEventListener("touchmove", touch)
  }, [isFolded])

  // A tab that is held over a chat goes there.
  const send = useSendTab()
  useDropZone("chat row", (held, at) => {
    const row = [...(box.current?.querySelectorAll<HTMLElement>("[data-session]") ?? [])].find((one) =>
      isIn(at, one.getBoundingClientRect()),
    )
    const to = row?.dataset.session
    if (!row || to === undefined) return undefined
    if (!canTake(held.sessionId, held.tab, to)) return null
    return {
      key: `chat ${to}`,
      look: "row",
      box: row.getBoundingClientRect(),
      leaves: true,
      land: () => send(held.sessionId, held.tab, to),
    }
  })

  const placeOf = new Map(places.flatMap((place) => place.view.sessions.map(({ id }) => [id, place] as const)))
  /** The computers that agents use, by the chat. */
  const used = new Map(
    places.toReversed().flatMap((place) => computerUsers(place).map(({ sessionId }) => [sessionId, place] as const)),
  )
  const byKey = new Map<string, { place: Place | undefined; inside: Session[]; under: ReadonlyMap<string, string> }>()
  for (const session of sessions) {
    if (isArchived(session)) continue
    const place = placeOf.get(session.id)!
    const key = keyOf(place, session)
    const folder = byKey.get(key)
    if (folder) folder.inside.push(session)
    else byKey.set(key, { place, inside: [session], under: new Map() })
  }
  const top: Session[] = []
  const underTop = new Map<string, string>()
  for (const [key, folder] of byKey) {
    const under = underIn(new Map(folder.inside.map((session) => [session.id, session])))
    const pinned = pinnedOf(folder.inside, under)
    const inside = folder.inside.filter(({ id }) => !pinned.has(id))
    for (const session of folder.inside) if (pinned.has(session.id)) top.push(session)
    for (const [id, by] of under) if (pinned.has(id) && pinned.has(by)) underTop.set(id, by)
    if (inside.length === 0) byKey.delete(key)
    else byKey.set(key, { ...folder, inside, under: new Map([...under].filter(([id]) => !pinned.has(id))) })
  }
  const dragged = (name: string) => (drag?.list === name ? drag.ids : undefined)
  const keys = inOrder([...byKey.keys()], dragged(FOLDERS) ?? order.folders)
  if (top.length > 0) byKey.set(PINNED, { place: undefined, inside: top, under: underTop })
  const folders = (top.length > 0 ? [PINNED, ...keys] : keys).map((key): Folder => {
    const { place, inside, under } = byKey.get(key)!
    const byId = new Map(inside.map((session) => [session.id, session]))
    const ends = new Map(inside.map((session) => [session.id, cameAt(key, session)]))
    const held = dragged(key)
    const ids = nested(held ? inOrder([...byId.keys()], held) : byEnd(ends, order.chats[key]), under)
    return { key, place, placeOf, under, inside: ids.map((id) => byId.get(id)!) }
  })

  const keep = (name: string, ids: string[]) => {
    if (name === FOLDERS) return setOrder({ ...order, folders: reordered(order.folders, ids) })
    // Of the chats and not of this device's clock: their computer may have another time.
    const at = Math.max(0, ...(byKey.get(name)?.inside.map((one) => cameAt(name, one)) ?? []))
    setOrder({ ...order, chats: { ...order.chats, [name]: { at, ids } } })
  }
  /** One whose page is open is there in any case. */
  const shownIn = ({ inside, under }: Folder) =>
    inside.filter(({ id }) => !under.has(id) || id === open || unfolded.includes(under.get(id)!))
  // Rows glide when their order changes, not when the page around them does. A lift measures them all again.
  const layout = JSON.stringify([
    drag?.list,
    folders.map((folder) => [folder.key, shownIn(folder).map(({ id }) => id)]),
  ])
  const idsIn = (name: string) =>
    name === FOLDERS
      ? keys
      : folders.filter(({ key }) => key === name).flatMap((one) => shownIn(one).map(({ id }) => id))
  const move = (name: string, id: string, place: number) =>
    movedTo(idsIn(name), id, place, folders.find(({ key }) => key === name)?.under)
  const unfold = (id: string) =>
    setUnfolded(
      unfolded.includes(id)
        ? unfolded.filter((one) => one !== id)
        : [...unfolded.filter((one) => placeOf.has(one)), id],
    )
  const drawn = useRef({ idsIn, move, keep, unfold })
  useLayoutEffect(() => {
    drawn.current = { idsIn, move, keep, unfold }
  })
  const [hands] = useState((): Hands => ({
    lift: (name) => setDrag({ list: name, ids: drawn.current.idsIn(name) }),
    order: (ids) => setDrag({ list: FOLDERS, ids }),
    over: (name, id, place) => {
      const now = drawn.current.move(name, id, place)
      if (now.join() !== drawn.current.idsIn(name).join()) setDrag({ list: name, ids: now })
    },
    drop: (name, kept) => {
      setDrag(undefined)
      if (kept) drawn.current.keep(name, drawn.current.idsIn(name))
    },
    step: (name, id, by) => {
      const ids = drawn.current.idsIn(name)
      // Past those under it, or under the next one.
      for (let place = ids.indexOf(id) + by; place >= 0 && place < ids.length; place += by) {
        const now = drawn.current.move(name, id, place)
        if (now.join() !== ids.join()) return drawn.current.keep(name, now)
      }
    },
    unfold: (id) => drawn.current.unfold(id),
  }))
  if (isFolded)
    return (
      <FoldedFolders
        folders={folders}
        open={open}
        linkTo={linkTo}
        onUnfold={(key) => setClosed(closed.filter((one) => one !== key))}
      />
    )
  return (
    <SidebarGroup ref={box}>
      <SidebarMenu
        render={<Reorder.Group ref={list} as="ul" axis="y" values={keys} onReorder={(ids) => hands.order(ids)} />}
      >
        {folders.map((folder) => (
          <FolderGroup
            key={folder.key}
            folder={folder}
            shown={shownIn(folder)}
            unfolded={unfolded}
            open={wide ? open : undefined}
            closed={closed.includes(folder.key)}
            onClose={(closes) =>
              setClosed([...closed.filter((key) => key !== folder.key), ...(closes ? [folder.key] : [])])
            }
            list={list}
            layout={layout}
            hands={hands}
            linkTo={linkTo}
            used={used}
          />
        ))}
      </SidebarMenu>
      <ArchivedRow count={sessions.filter(isArchived).length} />
      <FirstTalk />
    </SidebarGroup>
  )
}

/** The way to the chats that were put away, under all others. */
function ArchivedRow({ count }: { count: number }) {
  const navigator = useAppNavigator()
  if (count === 0) return null
  return (
    <button
      type="button"
      className={`${FOLDER_ROW} text-muted-foreground outline-hidden ring-sidebar-ring hover:bg-sidebar-hover focus-visible:ring-2`}
      onClick={() => navigator.openOverlay("archived")}
    >
      <span className={ROW_ICON}>
        <ArchiveIcon className="size-4" />
      </span>
      <span className="flex-1 text-left">Archived</span>
      <span className="tabular-nums">{count}</span>
    </button>
  )
}

/** A folder and its chats. A press on its name folds them away, and by it the folder is dragged with them. */
function FolderGroup(props: {
  folder: Folder
  /** Those of its chats that have a row. */
  shown: Session[]
  /** The chats that show those they began. */
  unfolded: string[]
  /** The session whose page is open. */
  open: string | undefined
  closed: boolean
  onClose: (closes: boolean) => void
  list: RefObject<HTMLUListElement | null>
  /** Another one: the rows were laid out again. */
  layout: string
  hands: Hands
  linkTo: ReturnType<typeof useSessionLink>
  used: Map<string, Place>
}) {
  const { folder, layout, hands, closed } = props
  const { place, placeOf, inside, under } = folder
  const chats = useRef<HTMLDivElement>(null)
  const lift = useLift({ axis: "y", onLift: () => hands.lift(FOLDERS), onDrop: (keep) => hands.drop(FOLDERS, keep) })
  const ids = props.shown.map(({ id }) => id)
  const isOpenInside = inside.some(({ id }) => id === props.open)
  return (
    <SidebarMenuItem
      className={lift.up ? "rounded-lg bg-(--raised) shadow-lg" : ""}
      // Those that are pinned stay at the top.
      render={
        place && (
          <Reorder.Item
            as="li"
            value={folder.key}
            layout="position"
            layoutDependency={layout}
            transition={transitions.settle}
            dragTransition={DROP}
            dragConstraints={props.list}
            tabIndex={undefined}
            {...lift.item}
          />
        )
      }
    >
      <Collapsible open={!closed} onOpenChange={(opens) => props.onClose(!opens)}>
        <FolderRow
          folder={folder}
          hides={closed ? { mark: markIn(folder, props.open), open: isOpenInside } : undefined}
          lift={lift}
        />
        {/* It cuts off what is over its edges, so there is room in it for the ring and the shadow of a row. */}
        <CollapsibleContent className="-mx-2 -mt-px -mb-1">
          <div className={`px-2 ${FOLDER_CHATS}`}>
            <SidebarMenuSub
              data-chat-rows
              render={
                <Reorder.Group
                  ref={chats}
                  as="div"
                  axis="y"
                  values={ids}
                  // Said in `over` of the row.
                  onReorder={() => {}}
                />
              }
            >
              <VirtualList
                items={props.shown.map((session) => ({
                  id: session.id,
                  session,
                  isUnder: under.has(session.id),
                  ...startedIn(folder, session.id, props.open),
                  isUnfolded: props.unfolded.includes(session.id),
                  node: placeOf.get(session.id)!.node,
                  online: placeOf.get(session.id)!.view.status === "online",
                  open: props.open === session.id,
                  folder: folder.key,
                  // Its own page says it, when that is beside the list.
                  uses: props.open === session.id ? undefined : props.used.get(session.id),
                  layout,
                }))}
                samples={samples}
                height={(_chat, _width, by) => by.chat}
              >
                {(chat) => <SessionRow {...chat} count={ids.length} list={chats} hands={hands} linkTo={props.linkTo} />}
              </VirtualList>
            </SidebarMenuSub>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </SidebarMenuItem>
  )
}

/** How many are under a chat, and what they do. */
function startedIn({ placeOf, inside, under }: Folder, id: string, open: string | undefined) {
  const started = inside.filter((one) => under.get(one.id) === id)
  return { started: started.length, startedMark: markIn({ placeOf, inside: started }, open) }
}

/**
 * There can be hundreds, under the page on a phone too, and one has news each time its agent begins or ends: the others
 * are not drawn again for it. So what it gets stays the same object while nothing in it is another.
 */
const SessionRow = memo(function SessionRow(props: {
  session: Session
  /** It is one that the agent of another chat began. */
  isUnder: boolean
  /** How many it began itself, and what they do. */
  started: number
  startedMark: Mark | undefined
  isUnfolded: boolean
  node: Place["node"]
  online: boolean
  open: boolean
  /** The computer that its agent uses, or has no permission for. */
  uses: Place | undefined
  folder: string
  /** How many are in its list. */
  count: number
  list: RefObject<HTMLDivElement | null>
  layout: string
  hands: Hands
  linkTo: ReturnType<typeof useSessionLink>
}) {
  const { session, node, online, open, uses, folder, hands, linkTo } = props
  const phone = useMode() === "stack"
  // What it does now, nobody knows without the node.
  const mark = online ? markOf(session, open ? session.id : undefined) : undefined
  const asks = phone && mark === "waiting"
  // Only the person at that computer can give a permission.
  const isBlocked = uses?.isHere && computerUsers(uses).some((user) => user.isBlocked)
  const [renaming, setRenaming] = useState(false)
  const lift = useLift({ axis: "y", onLift: () => hands.lift(folder), onDrop: (keep) => hands.drop(folder, keep) })
  const icon = useHop(online ? Number(session.status === "waiting") : undefined)
  // As a tab of the bench is moved, but up and down.
  const key = (e: KeyboardEvent) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!by || renaming || !e.shiftKey || !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    hands.step(folder, session.id, by)
  }
  // All rows are as high. Motion moves it by one place at a time, and is left behind when the list scrolls under it.
  const over = (y: number) => {
    const { top, height } = props.list.current!.getBoundingClientRect()
    hands.over(folder, session.id, Math.floor((y - top) / (height / props.count)))
  }
  return (
    <RowMenu
      overlay="chat"
      param={session.id}
      onOpen={lift.onMenu}
      row={
        <SidebarMenuSubItem
          {...lift.handle}
          data-chat-row
          data-asks={asks || undefined}
          data-blocked={(isBlocked && !asks) || undefined}
          data-under={props.isUnder || undefined}
          data-started={props.started > 0 || undefined}
          className={CHAT_ROW}
          onKeyDown={key}
          render={
            <Reorder.Item
              as="div"
              value={session.id}
              layout="position"
              layoutDependency={props.layout}
              transition={transitions.settle}
              dragTransition={DROP}
              dragConstraints={props.list}
              tabIndex={undefined}
              onDrag={(_, { point }) => over(point.y)}
              {...lift.item}
            />
          }
        />
      }
      items={<SessionMenuItems session={session} onRename={() => setRenaming(true)} />}
    >
      <SidebarMenuSubButton
        // What is too long is cut off by itself, and the icon may hop over the edge.
        className={`overflow-visible group-data-popup-open/menu-sub-item:bg-sidebar-hover has-[input]:bg-muted has-[input]:ring-2 has-[input]:ring-ring ${lift.up ? "scale-[1.03] bg-(--raised) shadow-lg" : ""}`}
        isActive={open}
        data-session={session.id}
        // Or the browser drags the link itself.
        draggable={false}
        render={
          renaming ? (
            <div />
          ) : (
            <Link
              to={linkTo(session.id)}
              prepare={session.agent !== undefined}
              onPointerDown={() => void node.readAhead(session.id)}
            />
          )
        }
      >
        <span ref={icon} data-part="icon" className={`${ROW_ICON} max-md:*:size-7!`}>
          <SessionIcon session={session} size={session.agent === undefined ? 20 : 16} flat={false} />
        </span>
        {renaming ? (
          <TitleField session={session} className="flex-1 bg-transparent!" onDone={() => setRenaming(false)} />
        ) : (
          <span data-part="title" className="min-w-0 flex-1 truncate">
            {session.title}
          </span>
        )}
        {phone ? (
          <Lines session={session} mark={mark} />
        ) : uses ? (
          <MousePointerClickIcon
            className="text-muted-foreground"
            aria-label={`Uses ${uses.isHere ? "this computer" : uses.name}`}
          />
        ) : (
          <StatusMark mark={mark} />
        )}
      </SidebarMenuSubButton>
      {asks && (
        // A finger on it does not lift the row.
        <span data-part="answer" onPointerDown={(press) => press.stopPropagation()}>
          <AnswerButton session={session} to={linkTo(session.id)} />
        </span>
      )}
      {isBlocked && !asks && (
        <span data-part="allow" onPointerDown={(press) => press.stopPropagation()}>
          <AllowComputerUse />
        </span>
      )}
      {props.started > 0 && (
        <StartedToggle
          count={props.started}
          mark={props.startedMark}
          isOpen={props.isUnfolded}
          onPress={() => hands.unfold(session.id)}
        />
      )}
    </RowMenu>
  )
})

/** What the row of a phone says besides the title: what its agent said last, and when; or what it asks. */
function Lines({ session, mark }: { session: Session; mark: Mark | undefined }) {
  const { said, asking, updatedAt } = session
  const waits = mark === "waiting"
  const words = waits ? asking?.text : said
  return (
    <>
      {!waits && (
        <span data-part="state">
          {mark && <StatusMark mark={mark} />}
          {mark !== "running" && whenOf(updatedAt)}
        </span>
      )}
      {words && (
        <span data-part="words" data-command={(waits && asking?.command !== undefined) || undefined}>
          {words}
        </span>
      )}
    </>
  )
}

function FolderRow(props: {
  folder: Folder
  /** Its chats are folded away: what they do, and whether the page of one is open. */
  hides: { mark: Mark | undefined; open: boolean } | undefined
  lift: ReturnType<typeof useLift>
}) {
  const { folder, hides, lift } = props
  const { place } = folder
  // One that works in it.
  const session = folder.inside[0]!
  const navigator = useAppNavigator()
  const { cwd, noFolder } = session
  const waiting = folder.inside.filter(({ status }) => status === "waiting").length
  const icon = useHop(hides && (!place || place.view.status === "online") ? waiting : undefined)
  const inside = (
    <>
      <span ref={icon} className={`${ROW_ICON} max-md:*:size-7!`}>
        {place ? (
          <FolderIcon place={place} path={noFolder ? undefined : cwd} size={24} />
        ) : (
          <PinIcon className="size-4 text-muted-foreground max-md:p-1" />
        )}
      </span>
      <span data-engraved className="truncate">
        {nameOf(folder)}
      </span>
      <ChevronDownIcon data-chevron className="-ml-1 size-3.5 flex-none text-muted-foreground" />
      <span className="flex-1" />
      {hides && <StatusMark mark={hides.mark} />}
    </>
  )
  const look = `${FOLDER_ROW} outline-hidden select-none ring-sidebar-ring ${hides?.open ? "bg-sidebar-accent" : "hover:bg-sidebar-hover data-popup-open:bg-sidebar-hover"}`
  if (!place || noFolder)
    return (
      <CollapsibleTrigger data-folder className={look} {...(place && lift.handle)}>
        {inside}
      </CollapsibleTrigger>
    )
  return (
    <RowMenu
      overlay="folder"
      param={session.id}
      onOpen={lift.onMenu}
      // Which computer it is on is said here only: beside the name it took the room of that.
      row={
        <CollapsibleTrigger
          data-folder
          className={look}
          title={place.id === undefined ? cwd : `${cwd} · ${place.name}`}
          {...lift.handle}
        />
      }
      items={
        <>
          <DropdownMenuItem disabled={place.view.status !== "online"} onClick={() => startIn(navigator, place, cwd)}>
            {NEW_CHAT_HERE}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigator.openOverlay("folder", { param: session.id })}>
            Change icon
          </DropdownMenuItem>
        </>
      }
    >
      {inside}
    </RowMenu>
  )
}
