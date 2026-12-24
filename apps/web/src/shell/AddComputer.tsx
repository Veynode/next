import { queryOptions, useQuery } from "@tanstack/react-query"
import type { MyAccount } from "@veynode/protocol"
import { Button, Spinner, toast, useCopy } from "@veynode/ui"
import { useEffect, useState } from "react"

import { node } from "../data/node"
import { accountQuery } from "./account"
import { INSTALL, INSTALL_WINDOWS } from "./InstallSteps"

/** While somebody looks here, a computer that has just joined is soon in the account. */
const LOOK_MS = 3000
/** After a while less often: veynode.com counts what is asked in a row, and begins anew after ten seconds without. */
const LATER_MS = 11_000
const SOON_MS = 3 * 60_000
/** Whoever copies the line at the last moment still has this long to paste it, and to wait for what it installs. */
const SPARE_MS = 2 * 60_000

const endOf = ({ until }: { until: number }) => until - SPARE_MS

/** A code is good for one computer: once that is in the account it takes another. The dialog may be opened again meanwhile. */
const codeQuery = (account: MyAccount | null | undefined) =>
  queryOptions({
    queryKey: [
      "login-code",
      account?.here,
      account?.devices.filter(({ kind }) => kind === "computer").map(({ id }) => id),
    ],
    queryFn: () => node.request("account/login_code", {}),
    enabled: !!account,
    staleTime: ({ state }) => (state.data ? endOf(state.data) - state.dataUpdatedAt : 0),
    // Not again and again when there is none to be had: then there is a button.
    refetchInterval: ({ state }) =>
      state.status !== "error" && !!state.data && Math.max(endOf(state.data) - Date.now(), 1000),
    refetchOnWindowFocus: true,
  })

/** The line that adds a computer to the account, and the waiting for it. Whoever shows this sees it come. */
export function AddComputer() {
  const [since] = useState(Date.now)
  const { data: account } = useQuery({
    ...accountQuery,
    refetchInterval: () => (Date.now() - since < SOON_MS ? LOOK_MS : LATER_MS),
  })
  const { data, error, isFetching, refetch } = useQuery(codeQuery(account))
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const left = data ? Math.max(Math.ceil((endOf(data) - now) / 1000), 0) : 0
  const code = left > 0 ? data?.code : undefined
  return (
    <div className="flex w-full flex-col gap-4">
      <ul className="flex flex-col gap-4">
        <Line
          what="Paste this in a terminal on that computer"
          code={code}
          around={(it) => `${INSTALL} VEYNODE_LOGIN_CODE='${it}' sh`}
        />
        <Line
          what="On Windows, paste this in PowerShell"
          code={code}
          around={(it) => `$env:VEYNODE_LOGIN_CODE='${it}'; ${INSTALL_WINDOWS}`}
        />
        <Line what="Or this, if it has Veynode already" code={code} around={(it) => `vn login ${it}`} />
      </ul>
      {error && code === undefined ? (
        <div role="alert" className="flex items-center justify-between gap-3 pl-3 text-sm text-muted-foreground">
          <p className="min-w-0 wrap-anywhere">{error.message}</p>
          <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 px-3 text-sm text-muted-foreground">
          <p role="status" className="flex items-center gap-2">
            <Spinner />
            Waiting for the computer
          </p>
          {code !== undefined && (
            <p className="flex-none tabular-nums">
              New code in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

type LineProps = {
  what: string
  /** Undefined: it is not there yet, or not any more. */
  code: string | undefined
  around: (code: string) => string
}

/** One line for a terminal. Its code is shown shortened, and copied whole, also by hand. */
function Line({ what, code, around }: LineProps) {
  const [copied, copy] = useCopy()
  const whole = code === undefined ? undefined : around(code)
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3 pl-3">
        <p className="text-sm text-muted-foreground">{what}</p>
        <Button
          variant="outline"
          size="sm"
          disabled={whole === undefined}
          onClick={() =>
            // A page that did not come over HTTPS has no clipboard.
            whole !== undefined && void copy(whole).catch(() => toast.error("Could not copy. Select the line instead"))
          }
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <code
        className="rounded-xl bg-muted p-3 font-mono text-sm wrap-anywhere select-all"
        onCopy={(event) => {
          event.preventDefault()
          if (whole !== undefined) event.clipboardData.setData("text/plain", whole)
        }}
      >
        {around(code?.replace(/^(vn_.{4})\S+/, "$1…") ?? "…")}
      </code>
    </li>
  )
}
