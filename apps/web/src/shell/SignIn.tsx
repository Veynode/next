import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { readGateway } from "@veynode/link"
import type { SignedInAs } from "@veynode/protocol"
import { Button, Input, Spinner, toast } from "@veynode/ui"
import { useAtom, useSetAtom } from "jotai"
import { type ComponentProps, type ReactNode, useState } from "react"

import { HOSTED } from "../data/hosted"
import { node } from "../data/node"
import { accountQuery, newRecoveryCode, unsavedCode } from "./account"
import { Heading } from "./Heading"
import { Labeled, PasswordField } from "./Labeled"
import { later } from "./later"
import { NewPassword } from "./NewPassword"
import { RecoveryCode } from "./RecoveryCode"
import { useShake } from "./use-shake"

/** While somebody waits here, it is soon seen that they opened the link, which may be on another device. */
const LOOK_MS = 10_000

const PasskeyButton = HOSTED && later(async () => (await import("./PasskeyButton")).PasskeyButton, null)

/**
 * `up`: makes an account. `verify`: its address has to be confirmed, with a link in a mail. `forgot`: asks for a link to
 * choose a new password, and `mailed` says that there is one. `reset`: the person came with that. `lost`: the new
 * password does not open the account's key. `over`: whether they want a new key.
 */
type Step = "in" | "up" | "verify" | "forgot" | "mailed" | "reset" | "lost" | "over"

/** What the fields say, by their names. */
type Written = { email?: string; password?: string; gateway?: string; code?: string }

/** Only a gateway's page can be asked for it, as the mailed link leads there. So the others never load it. */
const resetPassword = async (chosen: { token: string; email: string; password: string }) =>
  await (await import("../data/far/account")).account.reset(chosen)

/** Empty, it is the usual one. */
const at = ({ gateway }: Written) => (gateway?.trim() ? { gateway: readGateway(gateway.trim()) } : {})
const signIn = async ({ email = "", password = "", ...rest }: Written) =>
  await node.request("account/sign_in", { email, password, ...at(rest) })

const askForLink = async ({ email = "", ...rest }: Written) =>
  await node.request("account/forgot", { email, ...at(rest) })

type SignInProps = {
  /** The account is there, or the person does not want the new password. */
  onDone: () => void
  /** Of the mailed link that led here: first the person chooses a new password. */
  token?: string | undefined
}

/** The way into the person's account, from the first field to the end, for a computer and for a browser alike. */
export function SignIn({ onDone, token }: SignInProps) {
  const queries = useQueryClient()
  const [step, setStep] = useState<Step>(token === undefined ? "in" : "reset")
  /** It goes along to the next step. */
  const [written, setWritten] = useState<Written>({})
  const write = (more: Written) => setWritten((was) => ({ ...was, ...more }))
  const [hasGateway, setHasGateway] = useState(false)
  const [recoveryCode, setRecoveryCode] = useAtom(newRecoveryCode)

  const setUnsaved = useSetAtom(unsavedCode)

  const ending = useMutation({ mutationFn: () => queries.invalidateQueries(accountQuery), onSuccess: onDone })
  const goOn = (said: SignedInAs) => {
    toast.clearErrors()
    if (said.state === "taken") {
      toast.error("This email has an account already. Sign in to it")
      setStep("in")
    } else if (said.state !== "in") setStep(said.state === "verify" ? "verify" : "lost")
    else if (said.recoveryCode !== undefined) setRecoveryCode({ code: said.recoveryCode, email: written.email ?? "" })
    else {
      if (said.codeLost) setUnsaved(written.email)
      ending.mutate()
    }
  }
  const entering = useMutation({
    mutationFn: async (enter: () => Promise<SignedInAs>) => await enter(),
    onSuccess: goOn,
  })
  const asking = useMutation({
    mutationFn: askForLink,
    onSuccess: () => setStep("mailed"),
  })
  const field = useShake(entering.error ?? asking.error)

  const formOf = (action: string, enter: (written: Written) => Promise<SignedInAs>) => ({
    action,
    busy: entering.isPending,
    onSend: (next: Written) => {
      write(next)
      entering.mutate(() => enter(next))
    },
  })
  const email = (ref?: typeof field) => (
    <Labeled label="Email">
      {(id) => (
        <Input
          ref={ref}
          id={id}
          type="email"
          name="email"
          autoComplete="username"
          autoCapitalize="none"
          required
          defaultValue={written.email}
          onChange={(e) => write({ email: e.target.value })}
        />
      )}
    </Labeled>
  )
  const gateway = hasGateway && (
    <Labeled label="Gateway">
      {(id) => (
        <Input
          id={id}
          name="gateway"
          inputMode="url"
          placeholder="https://gateway.example.com"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          defaultValue={written.gateway}
          onChange={(e) => write({ gateway: e.target.value })}
        />
      )}
    </Labeled>
  )
  const back = <Quiet onClick={() => (token === undefined ? setStep("in") : onDone())}>Back to sign in</Quiet>

  if (recoveryCode !== undefined)
    return (
      <Column key="code">
        <Heading title="Save your recovery code" />
        <RecoveryCode
          code={recoveryCode}
          onSaved={() => {
            setRecoveryCode(undefined)
            ending.mutate()
          }}
        />
      </Column>
    )
  if (ending.isPending) return <Spinner className="mx-auto" />
  switch (step) {
    case "in":
      return (
        <Column key={step} isFirst>
          <Heading title="Sign in to Veynode" />
          <Form {...formOf("Sign in", signIn)}>
            {email()}
            <PasswordField
              ref={field}
              autoComplete="current-password"
              required
              aside={<Inline onClick={() => setStep("forgot")}>Forgot password?</Inline>}
            />
            {gateway}
          </Form>
          {PasskeyButton && <PasskeyButton disabled={entering.isPending} onSignedIn={goOn} />}
          <Other ask="New to Veynode?" onClick={() => setStep("up")}>
            Create an account
          </Other>
          {/* This page is from its own. */}
          {!HOSTED && !hasGateway && (
            <Others>
              <Quiet onClick={() => setHasGateway(true)}>Use another gateway</Quiet>
            </Others>
          )}
        </Column>
      )
    case "up":
      return (
        <Column key={step}>
          <Heading title="Create an account" />
          <Form
            {...formOf(
              "Create account",
              async ({ email = "", password = "", ...rest }) =>
                await node.request("account/sign_up", { email, password, ...at(rest) }),
            )}
          >
            {email()}
            <NewPassword ref={field} label="Password" email={written.email} />
            {gateway}
          </Form>
          <Other ask="Have an account?" onClick={() => setStep("in")}>
            Sign in
          </Other>
        </Column>
      )
    case "verify":
      return <Verify written={written} onSignedIn={goOn} back={back} />
    case "forgot":
      return (
        <Column key={step}>
          <Heading title="Forgot your password?">
            Is a computer still signed in? Set a new password there, in Settings under Change password. If not, we email
            you a link, and you also need your recovery code.
          </Heading>
          <Form
            action="Send the link"
            busy={asking.isPending}
            onSend={(next) => {
              write(next)
              asking.mutate(next)
            }}
          >
            {email(field)}
            {gateway}
          </Form>
          <Others>{back}</Others>
        </Column>
      )
    case "mailed":
      return (
        <Column key={step}>
          <Heading title="Check your email">
            If {written.email} has an account, it got a link to choose a new password, which works for an hour. No mail
            after a minute? Look in your spam folder.
          </Heading>
          <Others>
            <SendAgain send={async () => void (await askForLink(written))} />
            {back}
          </Others>
        </Column>
      )
    case "reset":
      return (
        <Column key={step}>
          <Heading title="Choose a new password">
            Every device is signed out and has to sign in again. Next you need your recovery code.
          </Heading>
          <Form
            {...formOf(
              "Save",
              async ({ email = "", password = "" }) => await resetPassword({ token: token ?? "", email, password }),
            )}
          >
            {email()}
            <NewPassword ref={field} label="New password" email={written.email} />
          </Form>
          <Others>
            <Quiet onClick={() => setStep("forgot")}>Send me a new link</Quiet>
            {back}
          </Others>
        </Column>
      )
    case "lost":
      return (
        <Column key={step}>
          <Heading title="Enter your recovery code">
            Your data is still encrypted with your old password. The code from when you made your account opens it.
          </Heading>
          <Form {...formOf("Continue", async ({ code = "" }) => await node.request("account/recover", { code }))}>
            <Labeled label="Recovery code">
              {(id) => (
                <Input
                  ref={field}
                  id={id}
                  name="code"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  className="font-mono"
                  required
                />
              )}
            </Labeled>
          </Form>
          <Others>
            <Quiet onClick={() => setStep("over")}>I have no code</Quiet>
            {back}
          </Others>
        </Column>
      )
    case "over":
      return (
        <Column key={step}>
          <Heading title="Start over?">
            Your account gets a new key. Every other device is signed out and has to sign in again. Your chats stay on
            your computers.
          </Heading>
          <Form destructive {...formOf("Start over", async () => await node.request("account/start_over", {}))} />
          <Others>
            <Quiet onClick={() => setStep("lost")}>Back</Quiet>
          </Others>
        </Column>
      )
  }
}

type VerifyProps = { written: Written; onSignedIn: (said: SignedInAs) => void; back: ReactNode }

/** A phone shows one page at a time. On a computer the window may be there to be seen while the person is in another. */
const isPersonHere = () =>
  document.visibilityState === "visible" && (document.hasFocus() || matchMedia("(pointer: coarse)").matches)

/**
 * Waits for the person to open the link that was mailed. Signing in mails another one, as long as nobody did. It goes on
 * only where they are: who signs in first gets the recovery code, and the link may have led them to another page.
 */
function Verify({ written, onSignedIn, back }: VerifyProps) {
  useQuery({
    queryKey: ["account-verified"],
    queryFn: async () => {
      if (!isPersonHere()) return false
      // They went on in another tab, which has the recovery code.
      const isIn = (await node.request("account/read", {})) !== null
      const said = isIn ? { state: "in" as const } : await node.request("account/verified", {})
      if (said) onSignedIn(said)
      return said !== null
    },
    refetchInterval: ({ state }) => (state.data ? false : LOOK_MS),
    refetchOnWindowFocus: true,
    gcTime: 0,
  })
  return (
    <Column>
      <Heading title="Check your email">
        We sent a link to {written.email}. Open it on any device, then come back here. No mail after a minute? Look in
        your spam folder.
      </Heading>
      <Spinner className="mx-auto" />
      <Others>
        <SendAgain send={async () => onSignedIn(await signIn(written))} />
        {back}
      </Others>
    </Column>
  )
}

/** Once: only so many mails go to one address. */
function SendAgain({ send }: { send: () => Promise<void> }) {
  const again = useMutation({ mutationFn: send })
  return (
    <Quiet disabled={again.isPending || again.isSuccess} onClick={() => again.mutate()}>
      {again.isSuccess ? "Sent again" : "Send it again"}
    </Quiet>
  )
}

type FormProps = {
  action: string
  destructive?: boolean
  busy: boolean
  onSend: (written: Written) => void
  children?: ReactNode
}

/** It is read when it is sent: what a password manager has filled in, a page may not hear of before. */
const Form = ({ action, destructive = false, busy, onSend, children }: FormProps) => (
  <form
    className="flex flex-col gap-4"
    onSubmit={(e) => {
      e.preventDefault()
      if (!busy) onSend(Object.fromEntries(new FormData(e.currentTarget)) as Written)
    }}
  >
    {children}
    <Button type="submit" size="lg" variant={destructive ? "destructive" : "default"} busy={busy}>
      {action}
    </Button>
  </form>
)

/**
 * Each step has a `key`, so that nothing of the one before is left in its fields. `data-unfinished`: all but the first
 * would be lost if the page was loaded again (router/keep-app.ts).
 */
const Column = ({ isFirst = false, children }: { isFirst?: boolean; children: ReactNode }) => (
  <div data-unfinished={isFirst ? undefined : ""} className="mx-auto flex w-full max-w-sm flex-col gap-4 py-4">
    {children}
  </div>
)
/** The other ways on. */
const Others = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap justify-center gap-x-1">{children}</div>
)
/** A button in a line of words. */
const Inline = (props: ComponentProps<typeof Button>) => (
  <Button variant="link" className="p-0 [--control:20px]" {...props} />
)
/** The one other way that most take. */
const Other = ({ ask, ...button }: { ask: string } & ComponentProps<typeof Button>) => (
  <p className="flex flex-wrap items-center justify-center gap-x-1.5 pt-1 text-sm text-muted-foreground">
    {ask} <Inline {...button} />
  </p>
)
const Quiet = (props: ComponentProps<typeof Button>) => (
  <Button variant="ghost" className="text-muted-foreground" {...props} />
)
