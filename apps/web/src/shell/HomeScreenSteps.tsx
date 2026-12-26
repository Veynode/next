import type { InstallWay } from "./install"
import { InstallPicture, type PictureName } from "./InstallPicture"

type Step = [picture: PictureName, what: string, detail?: string]

/** Apple keeps the app apart from Safari: nothing that is signed in there is so here. */
const ANEW: Step = ["icon", "Open Veynode from there", "Sign in there once more."]

/** In the words of each browser's own menus: iOS 27 as it is there, the others by the docs of Apple and Google. */
const STEPS: Record<InstallWay, Step[]> = {
  ios: [
    ["ios-menu", "Open the menu beside the address", "If you see a Share button, press that."],
    ["ios-share", "Press Share"],
    ["ios-more", "Press View More"],
    ["ios-add", "Choose Add to Home Screen"],
    ["ios-form", "Press Add", "Leave Open as Web App on."],
    ANEW,
  ],
  "mac-safari": [["mac-file", "In the File menu, choose Add to Dock"], ["mac-form", "Press Add"], ANEW],
  android: [
    ["android-menu", "Open the browser's menu"],
    ["android-install", "Choose Install", "Some call it Add to Home screen."],
    ["chrome-ask", "Press Install"],
    ["icon", "Open Veynode from there", "You stay signed in."],
  ],
  desktop: [
    ["chrome-bar", "Press the install icon", "In Chrome also: menu, Cast, save, and share."],
    ["chrome-ask", "Press Install", "You stay signed in."],
  ],
}

/** How the person makes an app of this page by hand, where the browser lets no page ask. */
export const HomeScreenSteps = ({ way }: { way: InstallWay }) => (
  <ol className="flex w-full flex-col gap-5">
    {STEPS[way].map(([picture, what, detail], n) => (
      <li key={what} className="flex flex-col gap-2.5">
        <div className="flex gap-3">
          <span className="grid size-6 flex-none place-items-center rounded-full bg-foreground text-sm font-semibold text-background">
            {n + 1}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{what}</span>
            {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
          </span>
        </div>
        <InstallPicture of={picture} />
      </li>
    ))}
  </ol>
)
