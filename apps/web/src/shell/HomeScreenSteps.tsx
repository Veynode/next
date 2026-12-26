import type { InstallWay } from "./install"
import { PictureSteps, type Step } from "./PictureSteps"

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
export const HomeScreenSteps = ({ way }: { way: InstallWay }) => <PictureSteps steps={STEPS[way]} />
