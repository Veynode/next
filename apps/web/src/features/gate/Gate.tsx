import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { LonePage } from "@veynode/navigation/react"
import { Button, Spinner, Sticker } from "@veynode/ui"
import type { ReactNode } from "react"

import { nodeMutation } from "../../data/queries"
import { accountQuery } from "../../shell/account"
import { Logo } from "../../shell/Logo"
import { Lost, LostButton } from "../../shell/Lost"
import { SignIn } from "../../shell/SignIn"
import { ComputerChoice } from "./ComputerChoice"

/** In the app of veynode.com, in place of all its pages while there is no computer to show: the way to the first one. */
export function Gate() {
  const { data: account, error, refetch } = useQuery(accountQuery)
  return (
    <LonePage role="main" className="bg-background">
      <div className="h-full overflow-y-auto overscroll-contain">
        {/* The keyboard takes its room from the end, so that what is in the middle stays in the middle. */}
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center gap-6 px-4 pt-[calc(var(--stack-inset-top,0px)+24px)] pb-[calc(var(--stack-inset-bottom,0px)+var(--stack-keyboard,0px)+24px)]">
          {account ? (
            <>
              <Sticker kind="laptop" size={88} />
              <ComputerChoice Title={Title} />
              <Leave email={account.email} />
            </>
          ) : account === null ? (
            <>
              <Logo size={88} />
              <Title>Sign in to Veynode</Title>
              {isIphoneTab() && (
                <p className="text-center text-sm text-balance text-muted-foreground">
                  Put this page on your home screen first: there it needs a sign-in of its own.
                </p>
              )}
              <SignIn />
            </>
          ) : error ? (
            <Lost mood="inactive" title="Not connected" detail={error.message}>
              <LostButton onClick={() => void refetch()}>Try again</LostButton>
            </Lost>
          ) : (
            <div data-slot="waiting-page">
              <Spinner />
            </div>
          )}
        </div>
      </div>
    </LonePage>
  )
}

const Title = ({ children }: { children: ReactNode }) => (
  <h1 className="text-center text-xl font-semibold text-balance wrap-anywhere">{children}</h1>
)

/** Who is in the wrong account gets out of it here: there is no Settings yet. */
function Leave({ email }: { email: string }) {
  const queries = useQueryClient()
  const leaving = useMutation({
    ...nodeMutation("account/sign_out"),
    onSuccess: () => queries.invalidateQueries(accountQuery),
  })
  return (
    <div className="flex max-w-full flex-col items-center text-sm text-muted-foreground">
      <p className="max-w-full truncate">{email}</p>
      <Button variant="ghost" size="sm" disabled={leaving.isPending} onClick={() => leaving.mutate({})}>
        Sign out
      </Button>
    </div>
  )
}

/** An app on an iPhone's home screen keeps nothing of what Safari has. */
const isIphoneTab = () =>
  /iPhone/.test(navigator.userAgent) && (navigator as { standalone?: boolean }).standalone === false
