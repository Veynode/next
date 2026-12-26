import { RouterClient } from "@tanstack/react-router/ssr/client"
import { StrictMode, startTransition } from "react"
import { hydrateRoot } from "react-dom/client"

import { keepUnsent } from "../data/kept-unsent"
import { takeKey } from "../data/link-key"
import { takeLink } from "../data/mailed-link"
import { getRouter } from "../router"
import { hearInstallOffer } from "../shell/install"
import { offerLaunchImages } from "../shell/launch-image"
import { keepApp } from "./keep-app"

hearInstallOffer()
takeKey()
void keepUnsent()
takeLink()
const router = getRouter()
// The stack keeps each page where it was. The router would scroll the window to its start whenever a page or a dialog
// opens or closes, away from where Safari's bars have it rest, and iOS shows that jump when a field takes the focus.
router.update({ ...router.options, scrollRestoration: () => false })

/** Start's own entry also brings what calls functions of a server, 43 kB. This app has no server. */
startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <RouterClient router={router} />
    </StrictMode>,
  )
})
keepApp()
// The first page comes before what only a home screen needs.
setTimeout(() => void offerLaunchImages(), 3000)
