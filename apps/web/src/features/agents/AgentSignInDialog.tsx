import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { OverlayComponent } from "@veynode/navigation/react"
import { type Agent, type AgentSignIn, NO_SIGN_IN, SIGN_IN_WAYS_SINCE } from "@veynode/protocol"
import {
  Action,
  Actions,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  shake,
  Spinner,
  Textarea,
  toast,
  useCopy,
} from "@veynode/ui"
import { CircleCheckIcon, KeyRoundIcon, SquareTerminalIcon, UserIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { begunSignIn } from "../../data/begun-sign-in"
import { Disconnected } from "../../data/link"
import { madeId } from "../../data/node"
import { type Place, placeKey } from "../../data/nodes"
import { GLOBAL, useAppNavigator } from "../../navigation"
import { reconnected } from "../../shell/connected"
import { Labeled, PasswordField } from "../../shell/Labeled"
import { Missing } from "../../shell/Missing"
import { pairsOf } from "../../shell/pairs"
import { newsOf } from "../../shell/reach"
import { hasBrowser } from "../../shell/server-sign-in"
import { paramOf } from "../../shell/tab-param"
import { usePlaceOf } from "../../shell/use-place-of"
import { agentsQuery, type SignInFor } from "../../shell/agent-sign-in"
import { startWith } from "../../shell/new-chat"
import { signInsQuery } from "./queries"
import { useSessionLink } from "./session-link"

/** Signs in to an agent. The overlay is about `<agent>:<computer>`, and says after that why: see `SignInFor`. */
export const AgentSignInDialog: OverlayComponent = ({ overlay, close }) => {
  const [id = "", computer, why] = (overlay.param ?? "").split(":")
  const { place, missing } = usePlaceOf(computer)
  const agent = place?.view.agents.find((one) => one.id === id)
  // Closed before that computer is there: the next one that is opened begins anew.
  const isThere = agent !== undefined
  const isOpen = useRef(false)
  useEffect(() => {
    isOpen.current = true
    return () => {
      isOpen.current = false
      setTimeout(() => {
        if (!isOpen.current && !isThere) begunSignIn.keep(`${id}:${computer}`, undefined)
      })
    }
  }, [id, computer, isThere])
  if (!place || !agent)
    return (
      <Missing>{place?.view.status === "online" ? "This agent is not on that computer any more" : missing}</Missing>
    )
  return <SigningIn place={place} agent={agent} why={why as SignInFor | undefined} close={close} />
}

const ICONS = { terminal: <SquareTerminalIcon />, browser: <UserIcon />, key: <KeyRoundIcon /> }

/** `resumes`: what the page began before it was loaded anew. */
type Resumed = { attempt: string; isOver?: boolean }
type Begun = { way: AgentSignIn; keys?: Record<string, string> | undefined; resumes?: Resumed | undefined }

/** The sign-in to each agent that was begun last. One before it ends for that, which is nothing to tell. */
const lastBegun = new Map<string, Begun>()
/** Those the person has gone on with in Tabs: closing the dialog does not end them. */
const elsewhere = new Set<string>()

/** Signs in one way. `onTerminal`: it goes on in that one. */
function useSigningIn(place: Place, { id, name }: Agent, onTerminal: (sessionId: string) => void) {
  const queries = useQueryClient()
  const isShown = useRef(false)
  const { node } = place
  // One from before that begins anew instead, which would end the one the person is at.
  const canGoOn = place.view.protocol >= SIGN_IN_WAYS_SINCE
  const key = `${id}:${placeKey(place)}`
  useEffect(() => {
    isShown.current = true
    return () => {
      isShown.current = false
      // Not when React only tries whether it comes back.
      setTimeout(() => {
        const begun = lastBegun.get(key)
        // Loaded anew, it may not have come to go on with it yet.
        const kept = begunSignIn.read(key)
        if (isShown.current || elsewhere.has(key)) return
        begunSignIn.keep(key, undefined)
        if (begun ? begun.way.place !== "browser" : !kept || kept.isOver) return
        lastBegun.delete(key)
        const stop = () => node.request("agent/sign_in_stop", { id })
        void stop().catch(async () => {
          // With a line that was cut the computer has not heard it.
          await reconnected(node)
          if (!lastBegun.has(key)) await stop().catch(() => {})
        })
      })
    }
  }, [key, id, node])
  return useMutation({
    mutationFn: async (begun: Begun) => {
      const { way, keys, resumes } = begun
      const isInBrowser = way.place === "browser"
      const isLast = () => lastBegun.get(key) === begun
      lastBegun.set(key, begun)
      elsewhere.delete(key)
      node.forgetSignInPage(id)
      let attempt = resumes?.attempt ?? madeId()
      let goesOn = resumes !== undefined
      let isLoadedAnew = goesOn
      const keep = (isOver = false) =>
        begunSignIn.keep(key, isInBrowser && canGoOn ? { attempt, way: way.id, at: Date.now(), isOver } : undefined)
      const forget = () => {
        lastBegun.delete(key)
        elsewhere.delete(key)
        begunSignIn.keep(key, undefined)
      }
      keep(resumes?.isOver)
      for (;;) {
        try {
          // What was never sent has not begun either.
          if (isInBrowser) await reconnected(node)
          if (!isLast()) return undefined
          const answer = await node.request("agent/sign_in", {
            ...{ id, way: way.id },
            ...(keys && { keys }),
            ...(isInBrowser && { attempt }),
            ...(goesOn && { goesOn }),
          })
          if (!isLast()) return undefined
          forget()
          if (isShown.current && answer === null) keep(true)
          return answer
        } catch (error) {
          const isCut = error instanceof Disconnected && isInBrowser && canGoOn
          if (!isCut) {
            if (!isLast()) return undefined
            const isUnknown = error instanceof Error && error.message === NO_SIGN_IN
            // The page has heard already that somebody is signed in.
            if (isUnknown && resumes?.isOver) {
              forget()
              if (isShown.current) keep(true)
              return null
            }
            if (isLoadedAnew && isUnknown) {
              attempt = madeId()
              goesOn = isLoadedAnew = false
              keep()
              continue
            }
            forget()
            throw error
          }
          // A phone cuts the line while the person is on the page. The computer goes on with it.
          await reconnected(node)
          if (!isLast()) return undefined
          goesOn = true
          isLoadedAnew = false
        }
      }
    },
    onSuccess: async (terminal, { way }) => {
      // Who has closed the dialog is not to be taken elsewhere.
      if (terminal) return isShown.current ? onTerminal(terminal.id) : undefined
      if (terminal === undefined) return
      if (!isShown.current) toast.done(way.place === "key" ? "The key is saved" : "Signed in", { detail: name })
      await queries.invalidateQueries(agentsQuery(place))
    },
  })
}

type SigningInProps = { place: Place; agent: Agent; why: SignInFor | undefined; close: () => void }

function SigningIn({ place, agent, why, close }: SigningInProps) {
  const { id, name } = agent
  const navigator = useAppNavigator()
  const linkTo = useSessionLink()
  const { data: ways, error, isPaused } = useQuery(signInsQuery(place, id))
  const signIn = useSigningIn(place, agent, (terminal) => navigator.navigate(linkTo(terminal)))
  // The way whose key is being written, or `null` when the person wants to see all of them.
  const [chosen, setChosen] = useState<AgentSignIn | null>()
  const begin = (way: AgentSignIn, keys?: Record<string, string>, resumes?: Resumed) => {
    setChosen(way.place === "key" ? way : undefined)
    if (way.place !== "key" || keys) signIn.mutate({ way, keys, resumes })
  }

  // They have asked for it already: with nothing to choose it begins.
  const isSettled = ways !== undefined && (ways.length === 1 || ways[0]?.isUsual)
  const begins = why !== "new" && isSettled && ways[0] && ways[0].place !== "key" ? ways[0] : undefined
  const hasBegun = useRef(false)
  useEffect(() => {
    if (!ways || hasBegun.current) return
    hasBegun.current = true
    const before = begunSignIn.read(`${id}:${placeKey(place)}`)
    const wayBefore = before && ways.find((way) => way.id === before.way)
    if (wayBefore) begin(wayBefore, undefined, before)
    else if (begins) begin(begins)
  })

  const { way: last } = signIn.variables ?? {}
  if (signIn.isSuccess && signIn.data === null && last)
    return <Done place={place} agent={agent} isKey={last.place === "key"} inChat={isOfChat(why)} close={close} />

  const usual = why === "key" ? (ways?.find(({ isUsed }) => isUsed) ?? ways?.find(isKey)) : undefined
  const only = ways?.length === 1 && isKey(ways[0]!) ? ways[0] : undefined
  const withKey = chosen === null ? only : (chosen ?? usual ?? only)
  const isWaiting = signIn.isPending && last?.place === "browser" && chosen === undefined
  const others = ways && ways.length > 1 && (
    <Button variant="ghost" size="lg" onClick={() => setChosen(null)}>
      Other ways
    </Button>
  )
  return (
    <>
      <DialogHeader>
        <DialogTitle>{withKey?.isUsed ? `Change the key of ${name}` : `Sign in to ${name}`}</DialogTitle>
        {why === "new" && !withKey && !isWaiting && (
          <DialogDescription>
            It is installed. To answer, it needs an account or a key, unless it has one already.
          </DialogDescription>
        )}
      </DialogHeader>
      {error && !ways ? (
        <p className="text-sm wrap-anywhere text-destructive">{error.message}</p>
      ) : !ways ? (
        isPaused ? (
          <DialogDescription>{newsOf(place) ?? "Not connected"}</DialogDescription>
        ) : (
          <Spinner className="mx-auto my-6" />
        )
      ) : ways.length === 0 ? (
        <DialogDescription>{name} does not say how. Look at its website.</DialogDescription>
      ) : isWaiting ? (
        <>
          <InBrowser place={place} agent={id} />
          {others}
        </>
      ) : withKey ? (
        <>
          <KeyForm
            key={withKey.id}
            way={withKey}
            on={place.isHere ? "this computer" : place.name}
            // One in the browser that still goes on gives way.
            busy={signIn.isPending && last?.place === "key"}
            onKeys={(keys) => begin(withKey, keys)}
          />
          {others}
        </>
      ) : chosen === null ? (
        <WayList ways={ways} busy={false} onWay={begin} />
      ) : (
        <Ways ways={ways} busy={signIn.isPending} onWay={begin} />
      )}
      {why === "new" && !isWaiting && (
        <Button variant="ghost" size="lg" onClick={() => startWith(navigator, place, id)}>
          Skip for now
        </Button>
      )}
    </>
  )
}

const isKey = ({ place }: AgentSignIn) => place === "key"
const isOfChat = (why: SignInFor | undefined) => why === "chat" || why === "key"

type WaysProps = { ways: AgentSignIn[]; busy: boolean; onWay: (way: AgentSignIn) => void }

/** The one to take as a button, the others behind it. Several that are as good stand side by side. */
function Ways({ ways, busy, onWay }: WaysProps) {
  const [main] = ways
  const end = ways.findIndex(({ place }) => place !== main?.place)
  const good = end === -1 ? ways : ways.slice(0, end)
  const others = ways.slice(good.length)
  return (
    <>
      {good.length === 1 && main ? (
        <Button size="lg" busy={busy} onClick={() => onWay(main)}>
          {main.name}
        </Button>
      ) : (
        <WayList ways={good} busy={busy} onWay={onWay} />
      )}
      {others.length > 0 && (
        <Collapsible className="flex flex-col gap-2">
          <CollapsibleTrigger render={<Button variant="ghost" size="lg" />}>Other ways</CollapsibleTrigger>
          <CollapsibleContent>
            <WayList ways={others} busy={busy} onWay={onWay} />
          </CollapsibleContent>
        </Collapsible>
      )}
    </>
  )
}

const WayList = ({ ways, busy, onWay }: WaysProps) => (
  <Actions isRead>
    {ways.map((way) => (
      <Action
        key={way.id}
        icon={ICONS[way.place]}
        name={way.name}
        detail={way.detail?.replaceAll("`", "")}
        disabled={busy}
        onClick={() => onWay(way)}
      />
    ))}
  </Actions>
)

type DoneProps = { place: Place; agent: Agent; isKey: boolean; inChat: boolean; close: () => void }

/** Nobody knows of a key whether it is a right one before the agent has used it. */
function Done({ place, agent: { id, name }, isKey, inChat, close }: DoneProps) {
  const navigator = useAppNavigator()
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CircleCheckIcon className="size-5 flex-none text-primary" />
          {isKey ? "The key is saved" : `Signed in to ${name}`}
        </DialogTitle>
        <DialogDescription>
          {isKey
            ? inChat
              ? "Press Try again in the chat: then it shows whether it is right."
              : `Whether it is right shows once ${name} answers.`
            : inChat
              ? "Your chat can go on: press Try again."
              : "You can chat with it now."}
        </DialogDescription>
      </DialogHeader>
      <Button size="lg" onClick={inChat ? close : () => startWith(navigator, place, id)}>
        {inChat ? "Back to the chat" : "Start a chat"}
      </Button>
    </>
  )
}

/** By then its page is there. */
const LATE_MS = 12_000

/** Whether the page leads back to an address that only the computer of the agent has. */
const endsThere = (url: string) =>
  /(?:\/|=|%2F|%3D){1,2}(?:localhost|127\.0\.0\.1|\[::1\]|%5B::1%5D|%5B%3A%3A1%5D)/i.test(url)

/** While the agent waits for the person on its page. It has opened that on its own computer, if that has a browser. */
function InBrowser({ place, agent }: { place: Place; agent: string }) {
  const navigator = useAppNavigator()
  const { isHere, name, view, node } = place
  const { url, words, code, takesCode } = view.signInPages[agent] ?? {}
  const { global } = view
  // The page that the agent opened comes back by itself. Only this one gives a code.
  const [isOpened, setIsOpened] = useState(false)
  const inTab = useMutation({
    mutationFn: async (page: string) => {
      const sessionId = global!.session.id
      const tab = await node.request("bench/open", { sessionId, kind: "web", url: page })
      elsewhere.add(`${agent}:${placeKey(place)}`)
      navigator.to(GLOBAL, {}, { search: { tab: paramOf(sessionId, tab) } })
    },
  })
  const [isLate, setIsLate] = useState(false)
  useEffect(() => {
    if (url) return
    const timer = setTimeout(() => setIsLate(true), LATE_MS)
    return () => clearTimeout(timer)
  }, [url])
  const opensHere = url !== undefined && (isHere || !endsThere(url))
  return (
    <>
      <p className="flex items-center gap-2.5 text-sm text-muted-foreground max-md:text-base">
        <Spinner className="flex-none" />
        {!url && !isHere
          ? "Getting the page…"
          : code
            ? "Open the page and write this code there"
            : isHere
              ? "Go on in your browser. It is seen here once you are signed in."
              : opensHere
                ? "Open the page and sign in there"
                : `Go on in the browser of ${name}`}
      </p>
      {isLate && !url && (
        <p className="text-sm max-md:text-base">No page has come yet. If none opens, take one of the other ways.</p>
      )}
      {words && <p className="text-sm wrap-anywhere max-md:text-base">{words}</p>}
      {code && <PageCode code={code} />}
      {url &&
        (opensHere ? (
          // It is the same page for whoever has its address: a phone does as well.
          <Button
            size="lg"
            // Here the agent has just opened it.
            variant={isOpened || (isHere && !code) ? "outline" : "default"}
            render={<a href={url} target="_blank" rel="noreferrer" />}
            nativeButton={false}
            onClick={() => setIsOpened(true)}
          >
            {isHere && !code ? "Open the page again" : "Open the page"}
          </Button>
        ) : (
          global &&
          hasBrowser(place) && (
            <Button size="lg" busy={inTab.isPending} onClick={() => inTab.mutate(url)}>
              {`Open it on ${name}`}
            </Button>
          )
        ))}
      {takesCode && (isOpened || !isHere) && <CodeForm place={place} agent={agent} />}
    </>
  )
}

/** To be written on the page. */
function PageCode({ code }: { code: string }) {
  const [copied, copy] = useCopy("Could not copy. Select the code instead")
  return (
    <div className="flex items-center gap-2 rounded-xl bg-muted py-2 pr-2 pl-4">
      <code className="min-w-0 flex-1 font-mono text-lg font-semibold tracking-wider wrap-anywhere select-all">
        {code}
      </code>
      <Button variant="ghost" onClick={() => void copy(code)}>
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  )
}

/** For what the page gives the person. Whether it was right comes with the end of the sign-in. */
function CodeForm({ place: { node }, agent }: { place: Place; agent: string }) {
  const [code, setCode] = useState("")
  const giving = useMutation({ mutationFn: () => node.request("agent/sign_in_code", { id: agent, code }) })
  const isGiven = giving.isPending || giving.isSuccess
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (code.trim() && !isGiven) giving.mutate()
      }}
    >
      <Labeled label="If the page shows a code, paste it here">
        {(id) => (
          <Input
            {...PLAIN}
            id={id}
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value)
              // An agent may ask again after a wrong one.
              giving.reset()
            }}
          />
        )}
      </Labeled>
      <Button type="submit" size="lg" busy={isGiven} disabled={!code.trim()}>
        Go on
      </Button>
    </form>
  )
}

/** What an agent says often has the address where one gets a key. */
const WithLinks = ({ text }: { text: string }) =>
  text.split(/(https:\/\/[^\s)]*[\w/])/).map((part, i) =>
    i % 2 ? (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noreferrer"
        className="text-(--link) underline-offset-4 hover:underline"
      >
        {part.replace("https://", "")}
      </a>
    ) : (
      part
    ),
  )

/** `on`: the name of the computer. */
type KeyFormProps = { way: AgentSignIn; on: string; busy: boolean; onKeys: (keys: Record<string, string>) => void }

/** What the agent wants to be given. */
function KeyForm({ way: { detail, variables = [] }, on, busy, onKeys }: KeyFormProps) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [text, setText] = useState("")
  const field = useRef<HTMLTextAreaElement>(null)
  const isWhole =
    variables.length === 0 ? text.trim() !== "" : variables.every((one) => one.isOptional || values[one.name]?.trim())
  const give = () => {
    if (!isWhole || busy) return
    if (variables.length > 0) return onKeys(values)
    const keys = pairsOf(text)
    if (keys) return onKeys(keys)
    toast.error("The key cannot be read", { sticker: "terminal", detail: "Write it as NAME=value" })
    shake(field.current!)
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        give()
      }}
    >
      <DialogDescription className="wrap-anywhere">
        {detail && <WithLinks text={`${detail.replaceAll("`", "").replace(/[.\s]+$/, "")}. `} />}
        It is kept on {on} only.
      </DialogDescription>
      {variables.map(({ name: variable, label = variable, isPlain, isOptional }) => {
        const shown = isOptional ? `${label} (optional)` : label
        const value = values[variable] ?? ""
        const change = (now: string) => setValues((before) => ({ ...before, [variable]: now }))
        return isPlain ? (
          <Labeled key={variable} label={shown}>
            {(id) => <Input {...PLAIN} id={id} value={value} onChange={(e) => change(e.target.value)} />}
          </Labeled>
        ) : (
          <PasswordField
            key={variable}
            label={shown}
            name={variable}
            autoComplete="new-password"
            value={value}
            onChange={(e) => change(e.target.value)}
          />
        )
      })}
      {variables.length === 0 && (
        <Labeled label="Key">
          {(id) => (
            <Textarea
              {...PLAIN}
              ref={field}
              id={id}
              placeholder="API_KEY=…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          )}
        </Labeled>
      )}
      <Button type="submit" size="lg" busy={busy} disabled={!isWhole}>
        Save the key
      </Button>
    </form>
  )
}

const PLAIN = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const
