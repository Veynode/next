import { useQuery } from "@tanstack/react-query"
import { Spinner } from "@veynode/ui"
import { useState } from "react"

import { unsent } from "../../data/unsent"
import { Choice, Group, useWork } from "./Choice"
import { windowsQuery } from "./queries"
import type { ChatBeside, OpenDesktop } from "./shortcuts"

type Props = { desktop: OpenDesktop; chat: ChatBeside; close: () => void }

/** What of the screen goes along with the next words in the chat beside it. */
export function ContextChoices({ desktop, chat, close }: Props) {
  const [picks, setPicks] = useState(false)
  const { busy, act } = useWork(() => {
    close()
    chat.show()
  })
  const add = (made: Blob, name: string, from?: DOMRect) =>
    unsent.addMade(chat.id, new File([made], name, { type: made.type }), from)
  const screen = async () => add(await chat.picture(), "Screen.jpg", chat.place())
  // As a file, and not among the person's own words: somebody else may have written it.
  const copied = async () => {
    const text = await desktop.clipboard()
    if (!text) throw new Error(`There is no text in the clipboard of ${desktop.name}`)
    await add(new Blob([text], { type: "text/plain" }), "Copied text.txt")
  }
  if (picks && chat.windows)
    return (
      <Windows
        id={chat.id}
        windows={chat.windows}
        busy={busy}
        onChoose={({ id, app }) =>
          act(async () => {
            const { data, mimeType } = await chat.capture(id)
            const end = mimeType === "image/png" ? "png" : "jpg"
            await add(new Blob([Uint8Array.fromBase64(data)], { type: mimeType }), `${app}.${end}`)
          })
        }
      />
    )
  return (
    <Group title="Add to Context">
      <Choice name="Whole screen" hint="A picture of it" disabled={busy} onClick={() => act(screen)} />
      {chat.windows && <Choice name="One window" hint="Choose which" disabled={busy} onClick={() => setPicks(true)} />}
      <Choice name="Copied text" hint={`What ${desktop.name} copied`} disabled={busy} onClick={() => act(copied)} />
    </Group>
  )
}

type WindowsProps = {
  id: string
  windows: NonNullable<ChatBeside["windows"]>
  busy: boolean
  onChoose: (window: { id: string; app: string }) => void
}

function Windows({ id, windows, busy, onChoose }: WindowsProps) {
  const { data, error } = useQuery(windowsQuery(id, windows))
  return (
    // A title says more than half a phone has room for.
    <Group title="Add a window to Context" className="sm:grid-cols-2">
      {data?.map((window) => (
        <Choice
          key={window.id}
          name={window.app}
          hint={window.title || "No title"}
          disabled={busy}
          onClick={() => onChoose(window)}
        />
      ))}
      {data === undefined && !error && <Spinner className="my-3 ml-3" />}
      {(error || data?.length === 0) && (
        <p className="text-sm text-muted-foreground">{error ? error.message : "No window is open there"}</p>
      )}
    </Group>
  )
}
