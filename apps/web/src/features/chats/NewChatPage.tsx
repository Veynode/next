import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AgentComposer } from "@veynode/chat"
import { useMode, usePage, useStackState } from "@veynode/navigation/react"
import { FOLDERS_SINCE, type Session } from "@veynode/protocol"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@veynode/ui"
import { useAtom } from "jotai"
import { type ReactNode, useEffect, useRef, useState } from "react"

import { useDraft, useNode, useNodes } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { keepSent } from "../../data/pictures"
import { NEW_CHAT, unsent, useUnsent } from "../../data/unsent"
import { useAppNavigator } from "../../navigation"
import { AgentIcon } from "../../shell/AgentIcon"
import { AgentPicker } from "../../shell/AgentPicker"
import { Page } from "../../shell/Page"
import { ComputerPicker } from "../agents/ComputerPicker"
import { folderName } from "../agents/folder-name"
import { FolderPicker } from "../agents/FolderPicker"
import { MoreFolders } from "../agents/MoreFolders"
import { NotConnected } from "../../shell/NotConnected"
import { tell } from "../../shell/tell"
import { installedAgentsQuery } from "../agents/queries"
import { PastChatsButton } from "../agents/PastChatsButton"
import { useSessionLink } from "../agents/session-link"
import { likeIn, wantedIn, writesAtOnceAtom } from "../../shell/new-chat"
import { startTransition } from "../agents/start-transition"
import { useOpenPicture } from "../bench/chat/PictureOverlay"
import { useConfigure } from "../bench/chat/use-configure"
import { useMentions } from "../bench/chat/use-mentions"
import { AgentsToGet } from "./AgentsToGet"
import { FirstStep } from "./FirstStep"
import { TerminalStart } from "./TerminalStart"

const RECENT = 5
const NO_MORE: string[] = []

type Kind = "chat" | "terminal"

/** Where a chat or a terminal is started. It stays while the connection is away, with the words in it. */
export function NewChatPage() {
  const { understood } = useNode()
  const { places } = useNodes()
  // A computer without an agent still has a terminal. One that is too old is waited for, also while it updates.
  const isThere = understood && places.some(({ view }) => view.understood)
  const waitsFor =
    places.find(({ view }) => view.status === "connecting") ??
    // It was heard of, in another version. The others are only away.
    places.find(({ view }) => view.name !== "" && !view.understood) ??
    places[0]
  const asked = useAsked()
  const phone = useMode() === "stack"
  if (isThere) return <Start key={asked} />
  return (
    <Page untitled={!phone}>
      <NotConnected place={waitsFor} main />
    </Page>
  )
}

/** The last chat that the Marketplace or a folder led here for. Both can be beside this very page, which then begins anew. */
function useAsked(): string {
  const { active } = usePage()
  const { search } = useStackState()
  // While another page is over this one the address is that one's.
  const wanted = active ? wantedIn(search) : undefined
  const now = wanted ? `${wanted.agent} ${wanted.on}` : active ? likeIn(search) : undefined
  const [asked, setAsked] = useState(now ?? "")
  if (now && now !== asked) setAsked(now)
  return asked
}

/** On which computer, where there are several. The words that are written stay when it is another one. */
function Start() {
  const { places, sessions } = useNodes()
  const { search } = useStackState()
  // The store leads here, for a chat with an agent of it.
  const [wanted] = useState(() => wantedIn(search))
  // `/clear` in a chat leads here, for one like it, and so does a folder.
  const [like] = useState(() => {
    const id = likeIn(search)
    return sessions.find((session) => session.id === id)
  })
  // As last time, if that one is connected, until the person says otherwise.
  const [chosen, setChosen] = useState(() => {
    const itsPlace = like && places.find(({ node }) => node.has(like.id))
    if (itsPlace) return itsPlace.id
    const wantedPlace = places.find((one) => placeKey(one) === wanted?.on)
    if (wantedPlace) return wantedPlace.id
    const online = places.filter(({ view }) => view.status === "online")
    return (online.find(({ node }) => sessions[0] && node.has(sessions[0].id)) ?? online[0])?.id
  })
  // The same on another computer, once the person has said it.
  const [kind, setKind] = useState<Kind>()
  const place = places.find(({ id }) => id === chosen) ?? places[0]!
  return (
    <StartOn
      key={place.id ?? ""}
      place={place}
      like={like && place.node.has(like.id) ? like : undefined}
      wanted={wanted && placeKey(place) === wanted.on ? wanted.agent : undefined}
      chosen={kind ?? ((wanted ?? like) && "chat")}
      onKind={setKind}
    >
      {places.length > 1 && <ComputerPicker places={places} value={place} onChange={setChosen} />}
    </StartOn>
  )
}

type StartOnProps = {
  place: Place
  /** The chat whose agent and folder it begins with. Default: the last ones. */
  like: Session | undefined
  /** The agent it begins with, before that. */
  wanted: string | undefined
  chosen: Kind | undefined
  onKind: (kind: Kind) => void
  children: ReactNode
}

/**
 * A chat, with which agent, how it is set, and the first words; or a terminal, and what runs in it. In which folder, for
 * both. `children`: what is chosen before. On a phone the composer is at the end of the page, where it is in the chat
 * too; on a wide screen all of it is in the middle.
 */
function StartOn({ place, like, wanted, chosen, onKind, children }: StartOnProps) {
  const phone = useMode() === "stack"
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const { agents, sessions } = place.view
  const written = useUnsent(NEW_CHAT)
  const openPicture = useOpenPicture(NEW_CHAT)
  const queries = useQueryClient()
  // As last time, until the person says otherwise. A chat started elsewhere meanwhile changes nothing here.
  const [last] = useState(like ?? sessions.find(({ signsInTo, installs }) => signsInTo === undefined && !installs))
  // The first agent was installed in one, to chat with it.
  const [hadNone] = useState(agents.length === 0)
  // What was written and not sent is to be seen again. It stays the chat when that is deleted.
  const [hasWritten, setHasWritten] = useState(false)
  if (!hasWritten && (written[0].text !== "" || written[0].attached.length > 0)) setHasWritten(true)
  const kind = chosen ?? (last && last.agent === undefined && !hadNone && !hasWritten ? "terminal" : "chat")
  // The person may come back from a terminal where one was installed.
  useQuery({ ...installedAgentsQuery(place), enabled: usePage().active })
  // Who has just signed in to an agent wants to chat with it.
  const [agentId, setAgentId] = useState(() => {
    const recent = sessions.find(({ agent, signsInTo, installs }) => agent ?? signsInTo ?? installs)
    return wanted ?? like?.agent ?? recent?.agent ?? recent?.signsInTo ?? recent?.installs?.agent
  })
  const [cwd, setCwd] = useState(last?.noFolder ? undefined : last?.cwd)
  const [more, setMore] = useState(NO_MORE)
  /** Without one there are only terminals. */
  const offered = agents.find(({ id }) => id === agentId) ?? agents[0]
  const agent = kind === "chat" ? offered : undefined
  const { id: draft, state: told, refusal } = useDraft(place, agent?.id, cwd, more)
  const { config, onConfigure } = useConfigure(
    `new ${placeKey(place)} ${agent?.id}`,
    told.config,
    async (id, value) => {
      if (agent) await place.node.configureDraft(agent.id, cwd, id, value, more)
    },
  )
  const state = { ...told, config }
  // Not only when the person has written it all and sends it.
  useEffect(() => {
    if (refusal) tell(refusal)
  }, [refusal])
  const page = useRef<HTMLDivElement>(null)
  const [writesAtOnce, setWritesAtOnce] = useAtom(writesAtOnceAtom)
  useEffect(() => {
    if (!writesAtOnce) return
    setWritesAtOnce(false)
    page.current?.querySelector("textarea")?.focus({ preventScroll: true })
  }, [writesAtOnce, setWritesAtOnce])
  const mentions = useMentions(place, draft)
  const folders = new Set(sessions.flatMap((session) => (session.noFolder ? [] : [session.cwd])))
  const kinds = offered && (
    <TabsList aria-label="What to start" className="flex-none">
      <TabsTrigger value="chat" className="px-3">
        Chat
      </TabsTrigger>
      <TabsTrigger value="terminal" className="px-3">
        Terminal
      </TabsTrigger>
    </TabsList>
  )
  const earlier = agent && <PastChatsButton place={place} agent={agent.id} />
  return (
    <Tabs
      value={agent ? "chat" : "terminal"}
      ref={page}
      onValueChange={onKind}
      // Files can be dropped anywhere on the page.
      data-chat={NEW_CHAT}
      className="h-full min-w-0 flex-1 gap-0"
    >
      {/* On a wide screen its row beside it is the title. The end of the switch is the column's, as a button's glyph. */}
      <Page untitled={!phone} over={phone} action={phone && kinds && <div className="mr-3 flex">{kinds}</div>}>
        <div
          data-slot={phone ? "chat-start" : undefined}
          className={`flex w-full flex-1 flex-col px-[max(1rem,calc(50%-24rem))] ${phone ? "" : "justify-center py-4"}`}
        >
          <div
            className={`flex flex-col items-center gap-4 text-center in-data-stack-tight:hidden ${phone ? "flex-1 justify-center py-4" : "mb-8"}`}
          >
            <AgentIcon agent={agent?.id} size={56} />
            <h2 className="max-w-full text-[22px] leading-[30px] font-semibold text-balance wrap-anywhere">
              {titleOf(agent ? "chat" : "terminal", cwd)}
            </h2>
            {agent && <FirstStep place={place} agent={agent} />}
            {/* It comes later than the rest, which stays where it is. */}
            {phone && <div className="-mt-2 flex h-9 items-center">{earlier}</div>}
          </div>
          <div className="mb-2 flex items-center justify-between gap-2 px-0.5 in-data-stack-tight:hidden">
            <div className="flex min-w-0 flex-wrap items-center gap-0.5">
              {children}
              <FolderPicker
                place={place}
                value={cwd}
                recent={[...folders].slice(0, RECENT)}
                onChange={(path) => {
                  setCwd(path)
                  setMore(
                    path === undefined
                      ? NO_MORE
                      : (now) => (now.includes(path) ? now.filter((one) => one !== path) : now),
                  )
                }}
              />
              {agent &&
                cwd !== undefined &&
                place.view.protocol >= FOLDERS_SINCE &&
                (state.takesFolders || more.length > 0) && (
                  <MoreFolders place={place} cwd={cwd} folders={more} recent={[...folders]} onChange={setMore} />
                )}
            </div>
            {!phone && kinds}
          </div>
          {agent ? (
            <TabsContent value="chat" className={`flex-none text-base ${phone ? "" : "min-h-[220px]"}`}>
              <AgentComposer
                agent={agent.name}
                state={state}
                unsent={written}
                first
                onSend={async (prompt) => {
                  const from = navigator.getState().stack.at(-1)?.key
                  const sessionId = await place.node.begin(agent.id, cwd, prompt, more)
                  keepSent(queries, sessionId, prompt)
                  // Who has gone elsewhere meanwhile stays there. It is in the list.
                  if (navigator.getState().stack.at(-1)?.key !== from) return unsent.drop(NEW_CHAT)
                  // In place of this page: going back leads to the list.
                  startTransition(() => {
                    navigator.navigate(linkTo(sessionId), { replace: true })
                    unsent.drop(NEW_CHAT)
                  })
                }}
                mentions={mentions}
                onRecall={async () => (draft ? place.node.request("session/prompts", { sessionId: draft }) : [])}
                // It is one already.
                onAfresh={(words) => written[1]((now) => ({ ...now, text: words }))}
                onConfigure={onConfigure}
                end={<AgentPicker agents={agents} value={agent} onChange={setAgentId} />}
                onPicture={openPicture}
              />
              {!phone && <div className="mt-6 flex px-1.5">{earlier}</div>}
            </TabsContent>
          ) : (
            <TabsContent value="terminal" className={`flex-none text-base ${phone ? "" : "min-h-[220px]"}`}>
              {!offered && <AgentsToGet place={place} />}
              <TerminalStart place={place} cwd={cwd} />
            </TabsContent>
          )}
        </div>
      </Page>
    </Tabs>
  )
}

function titleOf(kind: Kind, cwd: string | undefined): string {
  const where = cwd === undefined ? "" : ` in ${folderName(cwd)}`
  return kind === "chat" ? `What’s next${where}?` : `New terminal${where}`
}
