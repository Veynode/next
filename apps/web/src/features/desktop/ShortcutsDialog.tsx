import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogTitle, Keycap } from "@veynode/ui"
import { useAtomValue, useSetAtom } from "jotai"

import { Choice, Group } from "./Choice"
import { ContextChoices } from "./ContextChoices"
import { MORE_KEYS, openDesktopAtom, type OpenDesktop, pressKeys, recentShortcutsAtom, SHORTCUTS } from "./shortcuts"

const SHORT: Partial<Record<string, string>> = { PageUp: "PgUp", PageDown: "PgDn", Delete: "Del" }

/** What a keyboard would do on the desktop that is open under it. */
export const ShortcutsDialog: OverlayComponent = ({ close }) => {
  const desktop = useAtomValue(openDesktopAtom)
  return (
    <>
      <DialogHeader>
        <DialogTitle>{desktop ? "Shortcuts" : "No desktop is open"}</DialogTitle>
      </DialogHeader>
      {desktop && <Shortcuts desktop={desktop} close={close} />}
    </>
  )
}

function Shortcuts({ desktop, close }: { desktop: OpenDesktop; close: () => void }) {
  const { system, press, chat } = desktop
  const remember = useSetAtom(recentShortcutsAtom)
  return (
    <div className="flex flex-col gap-5">
      {chat && <ContextChoices desktop={desktop} chat={chat} close={close} />}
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
                  pressKeys(keys, press)
                  close()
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
            <Keycap
              key={code}
              className="min-w-0 px-0"
              onClick={() => {
                press([code])
                close()
              }}
            >
              {SHORT[code] ?? code}
            </Keycap>
          ))}
        </div>
      </section>
    </div>
  )
}
