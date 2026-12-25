import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogTitle } from "@veynode/ui"

import { windowBridge } from "../../data/web"
import { isMac, keysOf, SHORTCUTS, written } from "../../shell/shortcuts"

type Line = [name: string, ...keys: string[]]

/** What only the part that has the focus hears, which is where these are heard: here they are only told. */
const parts = (mac: boolean, isWindow: boolean): { title: string; lines: Line[] }[] => [
  {
    title: "Writing to an agent",
    lines: [
      ["Send", "Enter"],
      ["New line", "Shift+Enter", "Ctrl+J"],
      ["Stop", "Esc"],
      ["Stop, and send at once", "Main+Enter"],
      ["What you wrote before", "↑", "↓"],
      ["Files, commands, shell", "@", "/", "!"],
    ],
  },
  {
    title: "Tabs and chats, with the focus on one",
    lines: [
      ["Next or previous tab", "←", "→"],
      ["Close the tab", mac ? "⌫" : "Delete"],
      ["Move the tab", "Shift+Main+←", "Shift+Main+→"],
      ["Move the chat", "Shift+Main+↑", "Shift+Main+↓"],
    ],
  },
  {
    title: "Terminal",
    lines: [
      ["Copy", mac ? "Main+C" : "Shift+Ctrl+C"],
      ["Paste", "Main+V"],
      ["Select all", mac ? "Main+A" : "Shift+Ctrl+A"],
    ],
  },
  { title: "Screen of another computer", lines: [["Leave it for the buttons", "Shift+Esc"]] },
  ...(isWindow
    ? [
        {
          title: "Web page",
          lines: [
            ["Reload", "Main+R"],
            ["Write an address", "Main+L"],
          ] satisfies Line[],
        },
      ]
    : []),
]

/** All shortcuts there are. A terminal and the screen of another computer have the keys for themselves. */
export const ShortcutsDialog: OverlayComponent = () => {
  const [mac, isWindow] = [isMac(), windowBridge() !== undefined]
  const everywhere = SHORTCUTS.map((one) => ({ name: one.name, keys: [keysOf(one, mac, isWindow)] }))
  // Heard in every other app, by the node: mcp/front-window.ts.
  const shot = windowBridge()?.shotKeys
  if (shot) everywhere.push({ name: "In another app: send its window to a chat", keys: [`${shot} + ${shot}`] })
  const others = parts(mac, isWindow).map(({ title, lines }) => ({
    title,
    lines: lines.map(([name, ...keys]) => ({ name, keys: keys.map((one) => written(one, mac)) })),
  }))
  return (
    <>
      <DialogHeader>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-5 text-sm">
        {[{ title: "Everywhere", lines: everywhere }, ...others].map(({ title, lines }) => (
          <section key={title}>
            <h3 className="mb-1 text-xs text-muted-foreground">{title}</h3>
            <dl className="divide-y">
              {lines.map(({ name, keys }) => (
                <div key={name} className="flex gap-4 py-2">
                  <dt className="min-w-0 flex-1">{name}</dt>
                  <dd className="flex flex-none gap-3 text-muted-foreground">
                    {keys.map((one) => (
                      <kbd key={one} className="font-sans">
                        {one}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="text-muted-foreground">
          A terminal, a web page and the screen of another computer keep all keys while you write in them.
        </p>
      </div>
    </>
  )
}
