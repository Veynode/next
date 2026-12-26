import { queryOptions, useQuery } from "@tanstack/react-query"
import { type ComputerLook, type MyAccount, writeLook } from "@veynode/protocol"
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Input,
  Spinner,
  Sticker,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useCopy,
} from "@veynode/ui"
import { ChevronDownIcon } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"

import { node } from "../data/node"
import { accountQuery } from "./account"
import { COMPUTERS, IconChoice } from "./IconChoice"
import { INSTALL, INSTALL_WINDOWS } from "./InstallSteps"
import { lookOf } from "./look"
import { OnlyControlled } from "./OnlyControlled"

/** While somebody looks here, a computer that has just joined is soon in the account. */
const LOOK_MS = 3000
/** After a while less often: veynode.com counts what is asked in a row, and begins anew after ten seconds without. */
const LATER_MS = 11_000
const SOON_MS = 3 * 60_000
/** Whoever copies the line at the last moment still has this long to paste it, and to wait for what it installs. */
const SPARE_MS = 2 * 60_000

const endOf = ({ until }: { until: number }) => until - SPARE_MS

/** Who has copied it and still waits after this long is told where to look. */
const LONG_MS = 60_000

/** With pictures, for whoever has never used a terminal. */
const GUIDE = "https://veynode.com/install"

/**
 * In quotes only where a shell would make something else of it: of a gateway's address such as http://[::1], or of a name
 * with spaces. A `vn` from before does not know --icon, and in quotes it does not look at it.
 */
const inShell = (code: string) => (/[[\]~]| --(icon|name) /.test(code) ? `'${code}'` : code)
const onUnix = (code: string) => `${INSTALL} sh -s -- ${inShell(code)}`
const onWindows = (code: string) => `$env:VEYNODE_LOGIN_CODE='${code}'; ${INSTALL_WINDOWS}`

/** For a coding agent that runs on that computer. Its shell may have no terminal: then nobody is asked anything. */
const forAgent = (code: string, email: string) => `Install Veynode on this computer and add it to my account, ${email}.

On macOS or Linux, run:
${onUnix(code)}

On Windows, run in PowerShell:
${onWindows(code)}

- It needs the network and my home folder, but no sudo or administrator.
- If it asks to add this computer to the account of ${email}, answer y. If this computer is in another account already, ask me first.
- The code in it is good once and for a few minutes. If it has run out, ask me for a new one.
- If it fails, tell me the error and help me fix it.
- At the end run "vn status" (~/.local/bin/vn if vn is not found) and tell me if it worked.`

/** A code is good for one computer: once that is in the account it takes another. The dialog may be opened again meanwhile. */
const codeQuery = (account: MyAccount | null | undefined, controlled: boolean) =>
  queryOptions({
    queryKey: [
      "login-code",
      controlled,
      account?.here,
      account?.devices.filter(({ kind }) => kind === "computer").map(({ id }) => id),
    ],
    queryFn: () => node.request(controlled ? "account/controlled_code" : "account/login_code", {}),
    enabled: !!account,
    staleTime: ({ state }) => (state.data ? endOf(state.data) - state.dataUpdatedAt : 0),
    // Not again and again when there is none to be had: then there is a button.
    refetchInterval: ({ state }) =>
      state.status !== "error" && !!state.data && Math.max(endOf(state.data) - Date.now(), 1000),
    refetchOnWindowFocus: true,
  })

/** The ways to add a computer to the account, and the waiting for it. Whoever shows this sees it come. */
export function AddComputer() {
  const [since] = useState(Date.now)
  const [controlled, setControlled] = useState(false)
  const { data: account } = useQuery({
    ...accountQuery,
    refetchInterval: () => (Date.now() - since < SOON_MS ? LOOK_MS : LATER_MS),
  })
  const { data, error, isFetching, refetch } = useQuery(codeQuery(account, controlled))
  const [look, setLook] = useState<ComputerLook>({})
  const [now, setNow] = useState(Date.now)
  const [copiedAt, setCopiedAt] = useState<number>()
  const [first] = useState(() => (/Windows/.test(navigator.userAgent) ? "windows" : "unix"))
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const left = data ? Math.max(Math.ceil((endOf(data) - now) / 1000), 0) : 0
  const code = left > 0 && data ? data.code + writeLook(look) : undefined
  const way = { code, onCopied: () => setCopiedAt(Date.now()) }
  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <Tabs defaultValue={first} className="gap-4">
        <TabsList className="w-full">
          <TabsTrigger value="unix">Mac, Linux</TabsTrigger>
          <TabsTrigger value="windows">Windows</TabsTrigger>
          <TabsTrigger value="agent">With AI</TabsTrigger>
        </TabsList>
        <TabsContent value="unix">
          <Way {...way} around={onUnix} guide={/Linux/.test(navigator.userAgent) ? "linux" : "mac"}>
            In <b>Terminal</b> on that computer
          </Way>
        </TabsContent>
        <TabsContent value="windows">
          <Way {...way} around={onWindows} guide="windows">
            In <b>PowerShell</b> on that computer
          </Way>
        </TabsContent>
        <TabsContent value="agent">
          <Way {...way} button="Copy prompt" around={(it) => forAgent(it, account?.email ?? "")}>
            For a coding agent on that computer
          </Way>
        </TabsContent>
      </Tabs>
      {error && code === undefined ? (
        <div role="alert" className="flex items-center justify-between gap-3 pl-3 text-sm text-muted-foreground">
          <p className="min-w-0 wrap-anywhere">{error.message}</p>
          <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        copiedAt !== undefined && (
          <div
            role="status"
            className="flex items-center gap-2 px-3 text-sm text-muted-foreground [&_b]:font-medium [&_b]:text-foreground"
          >
            <Spinner className="flex-none" />
            {now - copiedAt > LONG_MS ? (
              <p>
                Still nothing? Look there: it may wait for your y, or say what went wrong. Then copy and run it again.
              </p>
            ) : (
              <p>
                Waiting for that computer. If it asks, type <b>y</b> there.
              </p>
            )}
          </div>
        )
      )}
      <Collapsible>
        <CollapsibleTrigger render={<Button variant="ghost" className="group w-full text-muted-foreground" />}>
          Options
          <ChevronDownIcon className="transition-transform group-aria-expanded:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="flex flex-col gap-3 pt-3">
            <Look
              look={look}
              onChange={(changed) => {
                setLook(changed)
                // The line copied before does not say it.
                setCopiedAt(undefined)
              }}
            />
            <OnlyControlled
              checked={controlled}
              onChange={(is) => {
                setControlled(is)
                // The line copied before is of the other kind.
                setCopiedAt(undefined)
              }}
            />
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}

/** What the computer is to be called and look like. Left alone, it is called as its system says. */
function Look({ look, onChange }: { look: ComputerLook; onChange: (look: ComputerLook) => void }) {
  return (
    <Collapsible className="flex flex-col gap-3">
      <div data-field="" className="flex items-center gap-2">
        <CollapsibleTrigger
          render={<Button variant="secondary" size="icon" aria-label="Icon" title="Icon" className="flex-none" />}
        >
          <Sticker {...lookOf(look.icon, "monitor")} size={24} />
        </CollapsibleTrigger>
        <Input
          aria-label="Name of the computer"
          placeholder="Name (optional)"
          enterKeyHint="done"
          autoComplete="off"
          maxLength={100}
          value={look.name ?? ""}
          onChange={(event) => onChange({ ...look, name: event.target.value })}
        />
      </div>
      <CollapsibleContent>
        <IconChoice
          icon={look.icon}
          kinds={COMPUTERS}
          usual="monitor"
          usualVaries
          onChoose={(icon) => onChange({ ...look, icon: icon ?? undefined })}
        />
      </CollapsibleContent>
    </Collapsible>
  )
}

type WayProps = {
  /** What to do with it. */
  children: ReactNode
  /** Undefined: it is not there yet, or not any more. */
  code: string | undefined
  around: (code: string) => string
  button?: string
  /** The system whose steps are shown one by one on the website. */
  guide?: "mac" | "linux" | "windows"
  onCopied: () => void
}

/** One text to copy. Its code is shown shortened, and copied whole, also by hand. */
function Way({ children, code, around, button = "Copy command", guide, onCopied }: WayProps) {
  const [copied, copy] = useCopy("Could not copy. Select the text instead")
  const whole = code === undefined ? undefined : around(code)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-3 text-muted-foreground [&_b]:font-medium [&_b]:text-foreground">
        <p className="min-w-0">{children}</p>
        {guide && (
          <a
            href={`${GUIDE}#${guide}`}
            target="_blank"
            rel="noreferrer"
            className="flex-none text-sm underline-offset-4 hover:underline"
          >
            Step by step
          </a>
        )}
      </div>
      <code
        className="max-h-56 overflow-y-auto overscroll-contain rounded-xl bg-muted p-3 font-mono text-sm wrap-anywhere whitespace-pre-wrap select-all"
        onCopy={(event) => {
          event.preventDefault()
          if (whole === undefined) return
          event.clipboardData.setData("text/plain", whole)
          onCopied()
        }}
      >
        {/* With a word joiner after each hyphen, or a line could end within `-s` or `--`. Copied is the text without. */}
        {around(code?.replace(/^(vn_.{4})\S+/, "$1…") ?? "…").replace(/-(?=[\w-])/g, "-\u2060")}
      </code>
      <Button
        size="lg"
        className="w-full"
        disabled={whole === undefined}
        onClick={() => {
          if (whole === undefined) return
          onCopied()
          void copy(whole)
        }}
      >
        {copied ? "Copied" : button}
      </Button>
    </div>
  )
}
