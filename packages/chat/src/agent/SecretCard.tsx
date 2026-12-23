import type { SecretPlace } from "@veynode/protocol"
import { Button, Input, Spinner, Sticker, toast } from "@veynode/ui"
import { ArrowUpIcon, XIcon } from "lucide-react"
import { createContext, use, useEffect, useState } from "react"

import { Answered } from "./QuestionCard"
import type { SecretItem } from "./timeline"
import type { OnAnswer } from "./types"

/** Hands a secret over for the place its question names. It is over when it is there, or when the person was told why not. */
export type OnSecret = (requestId: string, secret: string) => Promise<void>
export const SecretContext = createContext<OnSecret | null>(null)

/** What was typed and not sent does not stay for whoever comes by later. */
const FORGET_MS = 5 * 60_000

/** A password or a key for a place: what it is, why, and exactly where it goes. */
export function SecretCard({ item, onAnswer }: { item: SecretItem; onAnswer: OnAnswer }) {
  const give = use(SecretContext)
  // Nowhere else, unlike what is filled in elsewhere: neither with what a row keeps nor with what is not sent.
  const [secret, setSecret] = useState("")
  const [sending, setSending] = useState(false)
  useEffect(() => {
    if (!secret) return
    const timer = setTimeout(() => setSecret(""), FORGET_MS)
    return () => clearTimeout(timer)
  }, [secret])
  if (item.answer !== undefined) return <Answered {...givenOf(item)} />

  const { what, reason, place } = item.secret
  return (
    <form
      data-slot="question"
      className="wrap-anywhere"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault()
        if (!secret || !give) return
        setSecret("")
        setSending(true)
        void give(item.id, secret).finally(() => setSending(false))
      }}
    >
      <div className="flex items-start gap-3 text-sm">
        <Sticker kind={stickers[place.kind]} size={32} />
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold">{what}</h4>
          <p className="text-muted-foreground">{reason}</p>
          <div data-slot="secret-place">
            <Place place={place} />
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="-mt-1 -mr-2 text-muted-foreground"
          aria-label="Skip"
          disabled={sending}
          onClick={() => onAnswer(item.id, { kind: "decline" })}
        >
          <XIcon />
        </Button>
      </div>
      {/* A label, so that all of the capsule is the field. */}
      <label data-slot="secret-field">
        <Input
          type="password"
          data-bare=""
          aria-label={what}
          // Not that the agent never sees it: it may have written what takes it there.
          placeholder={place.kind === "file" ? "The agent can read it there" : "Goes there, not into the chat"}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          data-1p-ignore=""
          data-lpignore="true"
          disabled={sending}
          onPaste={(event) => {
            // The field would make one line of them, and nobody would see that the key is not what it was.
            if (!/[\r\n]./.test(event.clipboardData.getData("text"))) return
            event.preventDefault()
            toast.error("It has more than one line. Put it there yourself")
          }}
          value={secret}
          onChange={({ target }) => setSecret(target.value)}
        />
        <button type="submit" data-slot="composer-send" aria-label="Send" disabled={!secret && !sending}>
          {sending ? <Spinner /> : <ArrowUpIcon className="size-5" strokeWidth={2.4} />}
        </button>
      </label>
    </form>
  )
}

const stickers = { terminal: "terminal", command: "terminal", field: "monitor", file: "doc" } as const

/** All of where it goes, so that an odd place is seen. */
function Place({ place }: { place: SecretPlace }) {
  switch (place.kind) {
    case "terminal":
      return (
        <>
          Typed into {place.title}
          <pre>{place.asks}</pre>
        </>
      )
    case "command":
      return (
        <>
          Runs <code>{place.command}</code> and types it there
        </>
      )
    case "field":
      return (
        <>
          Put into {place.field ? <code>{place.field}</code> : "a field"} of {place.app}
          {place.window && `, “${place.window}”`}
        </>
      )
    case "file":
      return (
        <>
          Written to <code>{place.path}</code> as <code>{place.name}</code>
        </>
      )
  }
}

/** What stays of it, as of a question that was answered. */
export function givenOf({ secret: { what, place }, answer }: SecretItem): Parameters<typeof Answered>[0] {
  return {
    fields: [{ name: "secret", type: "text", label: what, required: true }],
    answer: { secret: answer === "done" ? doneOf(place) : answer === "failed" ? "It did not get there" : "Not given" },
  }
}

function doneOf(place: SecretPlace): string {
  switch (place.kind) {
    case "terminal":
      return `Typed into ${place.title}`
    case "command":
      return `Typed in for ${place.command}`
    case "field":
      return `Put into a field of ${place.app}`
    case "file":
      return `Written to ${place.path}`
  }
}
