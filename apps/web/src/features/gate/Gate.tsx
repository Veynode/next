import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { LonePage } from "@veynode/navigation/react"
import { Button, Spinner, Sticker } from "@veynode/ui"
import { useAtom, useAtomValue } from "jotai"
import type { MyAccount } from "@veynode/protocol"
import { type ReactNode, useState } from "react"

import { MOVED_TO } from "../../data/hosted"
import { mailedLink } from "../../data/mailed-link"
import { nodeMutation } from "../../data/queries"
import { accountQuery, newRecoveryCode, unsavedCode } from "../../shell/account"
import { AddComputer } from "../../shell/AddComputer"
import { Heading } from "../../shell/Heading"
import { HomeScreenSteps } from "../../shell/HomeScreenSteps"
import { installWay } from "../../shell/install"
import { Logo } from "../../shell/Logo"
import { Lost, LostButton } from "../../shell/Lost"
import { SignIn } from "../../shell/SignIn"
import { UnsavedCode } from "../../shell/UnsavedCode"
import { LetIn } from "./LetIn"
import { Scanned } from "./Scanned"

/** On a gateway's page, in place of all others: what a link was for, or the way to the first computer. */
export function Gate() {
  const [link, setLink] = useAtom(mailedLink)
  const isUnsaved = useAtomValue(unsavedCode) !== undefined
  return (
    <LonePage role="main" data-slot="lone-page">
      <div className="h-full overflow-y-auto overscroll-contain">
        {/* The keyboard takes its room from the end, so that what is in the middle stays in the middle. */}
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-4 pt-[calc(var(--stack-inset-top,0px)+24px)] pb-[calc(var(--stack-inset-bottom,0px)+var(--stack-keyboard,0px)+24px)] md:px-0">
          <div data-slot="lone-sheet" className="flex w-full flex-col items-center gap-6 md:p-8">
            {!isSecureContext ? (
              <Lost
                mood="failed"
                title="This address needs https"
                detail="Without it a browser cannot encrypt what goes to your computers."
              />
            ) : !link ? (
              <Account>
                {({ email }) =>
                  isUnsaved ? (
                    <Entry>
                      <UnsavedCode email={email} />
                    </Entry>
                  ) : (
                    <FirstComputer email={email} />
                  )
                }
              </Account>
            ) : link.is === "phone" ? (
              // Loaded again, the page would not know any more what it has scanned.
              <div data-unfinished="" className="contents">
                <Scanned of={link.key} onDone={() => setLink(undefined)} />
              </div>
            ) : link.is === "login" ? (
              // Loaded again, the page would not know any more which computer waits.
              <div data-unfinished="" className="contents">
                <Account>
                  {({ email }) => (
                    <>
                      <LetIn asking={link.asking} email={email} onDone={() => setLink(undefined)} />
                      <Leave email={email} />
                    </>
                  )}
                </Account>
              </div>
            ) : (
              <Entry>
                {link.is === "reset" ? (
                  <SignIn token={link.token} onDone={() => setLink(undefined)} />
                ) : (
                  <div className="flex flex-col items-center gap-6 py-4">
                    {link.is === "verified" ? (
                      <Heading title="Your email is verified">
                        Go back to where you signed up. If that page is closed, go on here. You get your recovery code
                        where you go on.
                      </Heading>
                    ) : (
                      <Heading title="This link is not good any more">Sign in, or ask for a new one there.</Heading>
                    )}
                    <Button variant="outline" size="lg" onClick={() => setLink(undefined)}>
                      Open Veynode here
                    </Button>
                  </div>
                )}
              </Entry>
            )}
          </div>
        </div>
      </div>
    </LonePage>
  )
}

/** `children`: for whoever is signed in. Everybody else signs in first. */
function Account({ children }: { children: (account: MyAccount) => ReactNode }) {
  // What was known before may be the reason to be here: another device has signed this one out.
  const { data: account, error, isFetchedAfterMount, refetch } = useQuery(accountQuery)
  // A new account may be known here before the person has its code.
  const isNew = useAtomValue(newRecoveryCode) !== undefined
  if (error && !isNew)
    return (
      <Lost mood="inactive" title="Not connected" detail={error.message}>
        <LostButton onClick={() => void refetch()}>Try again</LostButton>
      </Lost>
    )
  if (!isNew && (!isFetchedAfterMount || account === undefined))
    return (
      <div data-slot="waiting-page">
        <Spinner />
      </div>
    )
  if (isNew || !account)
    return (
      <Entry>
        <AppFirst isOffered={!isNew}>
          <SignIn onDone={() => {}} />
        </AppFirst>
        {MOVED_TO && !isNew && <Moved to={MOVED_TO} />}
      </Entry>
    )
  return children(account)
}

const FirstComputer = ({ email }: { email: string }) => (
  <>
    <Sticker kind="laptop" size={88} />
    <Heading title="Add your computer" />
    <AddComputer />
    <Leave email={email} />
  </>
)

/** Whoever has to sign in anyway does it best where Veynode is now. */
const Moved = ({ to }: { to: string }) => (
  <Button variant="ghost" size="lg" onClick={() => window.open(to, "_self")}>
    Veynode is at {new URL(to).host} now
  </Button>
)

/** What follows the logo has room of its own over and under it, which the sheet has already. */
const Entry = ({ children }: { children: ReactNode }) => (
  <div className="flex w-full flex-col items-center gap-2 md:-mb-4">
    <Logo size={72} />
    {children}
  </div>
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

/**
 * An app on an iPhone's Home Screen keeps nothing of what Safari has: who wants one signs in there and not here.
 * `isOffered`: not beside a recovery code, which is shown once.
 */
function AppFirst({ isOffered, children }: { isOffered: boolean; children: ReactNode }) {
  const [wantsApp, setWantsApp] = useState(false)
  if (installWay() !== "ios") return children
  const isShown = wantsApp && isOffered
  return (
    <>
      {/* It goes on behind the steps: it may wait for a mail, or have words in it. */}
      <div className={isShown ? "hidden" : "contents"}>{children}</div>
      {isShown ? (
        <div className="flex w-full flex-col items-center gap-6 py-4">
          <Heading title="Install Veynode">Then sign in there. Here you do not need to.</Heading>
          <HomeScreenSteps way="ios" />
          <Button variant="outline" size="lg" className="w-full" onClick={() => setWantsApp(false)}>
            Sign in here instead
          </Button>
        </div>
      ) : (
        isOffered && (
          <Button variant="ghost" size="lg" onClick={() => setWantsApp(true)}>
            Install it as an app first
          </Button>
        )
      )}
    </>
  )
}
