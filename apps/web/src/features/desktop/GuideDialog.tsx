import type { OverlayComponent } from "@veynode/navigation/react"
import { DialogHeader, DialogTitle } from "@veynode/ui"

const GUIDE: { title: string; ways: [does: string, how: string][] }[] = [
  {
    title: "With the trackpad",
    ways: [
      ["Move the pointer", "One finger. A fast one goes further"],
      ["Click", "Tap, or press Click"],
      ["Right click", "Tap with two fingers, or press Right click"],
      ["Scroll", "Two fingers, or hold the ball and push it"],
      ["Drag", "Hold Click and move, tap and move at once, or use three fingers"],
      ["Zoom", "Pinch"],
    ],
  },
  {
    title: "With one window",
    ways: [
      ["Click", "Tap the place itself"],
      ["Right click", "Keep a finger on it"],
      ["Scroll", "One finger"],
      ["Zoom", "Pinch, then move it with two fingers"],
    ],
  },
]

/** What fingers do on another computer's screen. On its side a phone has no trackpad: there the picture is one. */
export const GuideDialog: OverlayComponent = () => (
  <>
    <DialogHeader className="pr-10">
      <DialogTitle className="leading-normal">How to use</DialogTitle>
    </DialogHeader>
    <div className="flex flex-col gap-5 text-sm">
      {GUIDE.map(({ title, ways }) => (
        <section key={title}>
          <h3 className="mb-1 text-xs text-muted-foreground">{title}</h3>
          <dl className="divide-y">
            {ways.map(([does, how]) => (
              <div key={does} className="flex gap-4 py-2.5">
                <dt className="w-32 flex-none font-medium">{does}</dt>
                <dd className="text-muted-foreground">{how}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p className="text-muted-foreground">
        Files you send are in the Downloads folder of that computer. With a mouse you can also drop them on its screen.
      </p>
      <p className="text-muted-foreground">
        A phone on its side has no room for the trackpad: there the picture is the trackpad.
      </p>
    </div>
  </>
)
