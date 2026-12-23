import type { OverlayComponent } from "@veynode/navigation/react"
import { LONGEST_COPY } from "@veynode/protocol"
import { Button, DialogHeader, DialogTitle, Keycap, toast } from "@veynode/ui"
import { useAtomValue, useSetAtom } from "jotai"
import { type ReactNode, useState } from "react"

import {
  codesOf,
  MORE_KEYS,
  openDesktopAtom,
  type OpenDesktop,
  PASTE,
  recentShortcutsAtom,
  SHORTCUTS,
} from "./shortcuts"

const SHORT: Partial<Record<string, string>> = { PageUp: "PgUp", PageDown: "PgDn", Delete: "Del" }

/** What a keyboard would do on the desktop that is open under it. */
export const ShortcutsDialog: OverlayComponent = ({ close }) => {
  const desktop = useAtomValue(openDesktopAtom)
  return (
    <>
      <DialogHeader className="pr-10">
        <DialogTitle className="leading-normal">{desktop ? "Shortcuts" : "No desktop is open"}</DialogTitle>
      </DialogHeader>
      {desktop && <Shortcuts desktop={desktop} close={close} />}
    </>
  )
}

function Shortcuts({ desktop, close }: { desktop: OpenDesktop; close: () => void }) {
  const { system, press } = desktop
  const remember = useSetAtom(recentShortcutsAtom)
  const run = (codes: readonly string[]) => {
    press(codes)
    close()
  }
  return (
    <div className="flex flex-col gap-5">
      <Clipboard desktop={desktop} close={close} />
      {SHORTCUTS.map(({ title, shortcuts }) => {
        const own = shortcuts.flatMap((shortcut) => {
          const keys = shortcut[system]
          return keys === undefined ? [] : [{ shortcut, keys }]
        })
        if (own.length === 0) return undefined
        return (
          <Group key={title} title={title}>
            {own.map(({ shortcut, keys }) => (
              <Choice
                key={shortcut.name}
                name={shortcut.name}
                hint={keys}
                onClick={() => {
                  remember(shortcut)
                  run(codesOf(keys))
                }}
              />
            ))}
          </Group>
        )
      })}
      <section>
        <h3 className="mb-2 text-xs text-muted-foreground">Keys</h3>
        <div className="grid grid-cols-6 gap-2 pb-[3px]">
          {MORE_KEYS.map((code) => (
            <Keycap key={code} className="min-w-0 px-0" onClick={() => run([code])}>
              {SHORT[code] ?? code}
            </Keycap>
          ))}
        </div>
      </section>
    </div>
  )
}

/** Between the clipboard of this device and the one of that computer. */
function Clipboard({ desktop, close }: { desktop: OpenDesktop; close: () => void }) {
  const [busy, setBusy] = useState(false)
  // Asked for in the press itself: a browser gives and takes the clipboard only then.
  const act = (work: () => Promise<unknown>) => {
    setBusy(true)
    work().then(close, (error: Error) => {
      setBusy(false)
      // The browser's own words are for programmers.
      toast.error(error instanceof DOMException ? "This browser does not let Veynode use the clipboard" : error.message)
    })
  }
  const paste = async () => {
    const text = await navigator.clipboard.readText()
    if (!text) throw new Error("There is no text to paste")
    if (text.length > LONGEST_COPY) throw new Error("This text is too long to paste")
    await desktop.clipboard(text)
    desktop.press(codesOf(PASTE[desktop.system]))
  }
  const copy = () => {
    const text = desktop.clipboard().then((copied) => {
      if (!copied) throw new Error(`There is no text in the clipboard of ${desktop.name}`)
      return new Blob([copied], { type: "text/plain" })
    })
    // The browser may give up first, and says less.
    return Promise.all([text, navigator.clipboard.write([new ClipboardItem({ "text/plain": text })])])
  }
  return (
    <Group title="Clipboard" wide>
      <Choice name="Paste from here" hint="What this device copied" disabled={busy} onClick={() => act(paste)} />
      <Choice name="Copy to here" hint={`What ${desktop.name} copied`} disabled={busy} onClick={() => act(copy)} />
    </Group>
  )
}

function Group({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs text-muted-foreground">{title}</h3>
      <div className={`grid grid-cols-2 gap-1.5 ${wide ? "" : "sm:grid-cols-3"}`}>{children}</div>
    </section>
  )
}

type ChoiceProps = { name: string; hint: string; disabled?: boolean; onClick: () => void }

function Choice({ name, hint, disabled, onClick }: ChoiceProps) {
  return (
    <Button
      data-wide
      variant="secondary"
      className="h-auto min-w-0 flex-col items-start gap-0 px-3 py-1.5"
      disabled={disabled}
      onClick={onClick}
    >
      <span className="max-w-full truncate">{name}</span>
      <span className="max-w-full truncate text-xs font-normal text-muted-foreground">{hint}</span>
    </Button>
  )
}
