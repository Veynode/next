import { MotionProvider, SmallScreen, Toaster, ToastSticker } from "@veynode/ui"
import { createRoot } from "react-dom/client"

import "./page.css"
import { Git } from "./Git"
import { start } from "./store"

start()
// A press beside the frame is not heard in it, only that the frame is left: an open menu closes, as it would in a page.
addEventListener("blur", () => {
  for (const menu of [...document.querySelectorAll("[role=menu]")].reverse())
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
})
createRoot(document.getElementById("root")!).render(
  <MotionProvider>
    {/* The page is as wide as its panel, which is narrow on a wide screen too. */}
    <SmallScreen value="(width < 440px)">
      <Git />
    </SmallScreen>
    <Toaster picture={ToastSticker} />
  </MotionProvider>,
)
