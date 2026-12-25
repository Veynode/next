import { useMutation, useQuery } from "@tanstack/react-query"
import { wordOfKey } from "@veynode/link"
import type { OverlayComponent } from "@veynode/navigation/react"
import type { MyAccount } from "@veynode/protocol"
import { Button, DialogDescription, DialogHeader, DialogTitle, Spinner } from "@veynode/ui"
import { CheckIcon } from "lucide-react"
import { useState } from "react"

import { node } from "../../data/node"
import { nodeMutation } from "../../data/queries"
import { accountQuery } from "../../shell/account"
import { DeviceWord } from "../../shell/DeviceWord"
import { InAccount } from "./InAccount"
import { QrCode } from "./QrCode"

const LOOK_MS = 2000

/** Brings the person's phone into the account: it scans, and they say yes here. */
export const PhoneDialog: OverlayComponent = ({ close }) => {
  const { data: account } = useQuery(accountQuery)
  return (
    <>
      <DialogHeader>
        <DialogTitle>Your phone</DialogTitle>
        {account === null && (
          <DialogDescription>Sign in here first. Your phone then only scans a code.</DialogDescription>
        )}
      </DialogHeader>
      <InAccount>{(mine) => <AddPhone account={mine} close={close} />}</InAccount>
    </>
  )
}

function AddPhone({ account, close }: { account: MyAccount; close: () => void }) {
  // Those before it. A phone is there once another one is.
  const [before, setBefore] = useState<string[]>()
  const shown = useQuery({
    queryKey: ["scan", account.email],
    queryFn: () => node.request("account/show_scan", {}),
    staleTime: Infinity,
    gcTime: 0,
    refetchInterval: ({ state }) => (state.data ? Math.max(state.data.until - Date.now(), 1000) : false),
  })
  const key = shown.data?.key
  const { data: asker, error } = useQuery({
    queryKey: ["scan", "asker", key],
    queryFn: () => node.request("account/scanned", { key: key! }),
    enabled: key !== undefined,
    gcTime: 0,
    refetchInterval: ({ state }) => (state.data ? false : LOOK_MS),
  })
  const letting = useMutation({
    ...nodeMutation("account/let_in"),
    onMutate: () => setBefore(account.devices.map(({ id }) => id)),
  })
  useQuery({ ...accountQuery, refetchInterval: letting.isSuccess ? LOOK_MS : false })
  const isIn = letting.isSuccess && account.devices.some(({ id }) => !before!.includes(id))
  const problem = shown.error ?? error

  if (isIn)
    return (
      <Steps>
        <span className="grid size-14 place-items-center rounded-full bg-muted">
          <CheckIcon className="size-7" />
        </span>
        <p role="status" className="text-lg font-semibold">
          {asker?.name} is connected
        </p>
        <Button size="lg" className="w-full" onClick={close}>
          Done
        </Button>
      </Steps>
    )
  if (problem)
    return (
      <Steps>
        <p role="alert" className="text-muted-foreground">
          {problem.message}
        </p>
        <Button size="lg" variant="outline" onClick={() => void shown.refetch()}>
          Try again
        </Button>
      </Steps>
    )
  if (!shown.data) return <Spinner className="mx-auto my-20" />
  if (asker)
    return (
      <Steps>
        <p role="status" className="text-lg font-semibold">
          Let {asker.name} in?
        </p>
        <p className="text-balance text-muted-foreground">
          It can then reach all of your computers. It has to show this code:
        </p>
        <DeviceWord>{wordOfKey(asker.key)}</DeviceWord>
        <div className="flex w-full flex-col gap-1">
          <Button
            size="lg"
            busy={letting.isPending || letting.isSuccess}
            onClick={() => letting.mutate({ key: asker.key })}
          >
            Let in
          </Button>
          <Button
            size="lg"
            variant="ghost"
            disabled={letting.isPending || letting.isSuccess}
            onClick={() => void shown.refetch()}
          >
            Not mine
          </Button>
        </div>
      </Steps>
    )
  return (
    <Steps>
      <p className="text-muted-foreground">Scan this with its camera</p>
      <QrCode text={shown.data.page} />
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner />
        Waiting for your phone
      </p>
    </Steps>
  )
}

const Steps = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-4 text-center wrap-anywhere">{children}</div>
)
