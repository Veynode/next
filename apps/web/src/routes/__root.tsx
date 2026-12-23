import { QueryClientProvider } from "@tanstack/react-query"
import {
  createRootRoute,
  HeadContent,
  Scripts,
  type StaticDataRouteOption,
  useHydrated,
  useRouter,
} from "@tanstack/react-router"
import { useSetAtom } from "jotai"
import { type ReactNode, useEffect, useState } from "react"
import { StackProvider } from "@veynode/navigation/react"
import { MOBILE_BREAKPOINT, MotionProvider, toast, Toaster, ToastSticker } from "@veynode/ui"

import appCss from "../app.css?url"
import { BASE, HOSTED } from "../data/hosted"
import { nodes, useNode, useNodes } from "../data/node"
import { windowBridge } from "../data/web"
import { createQueryClient } from "../data/queries"
import { askedLinkAtom } from "../features/bench/links"
import { createAppNavigator, NOT_FOUND } from "../navigation"
import { overlays } from "../overlays"
import { AppError } from "../shell/Page"
import { later, loadTheRest } from "../shell/later"
import { Shell } from "../shell/Shell"
import { readScript, Splash } from "../shell/Splash"
import { tell } from "../shell/tell"
import { followTheme, readTheme } from "../shell/theme"

export const Route = createRootRoute({
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      // An App cannot lead its frame to anywhere else, which would be a way out for what it knows.
      { httpEquiv: "Content-Security-Policy", content: `frame-src ${HOSTED ? "'self'" : "http://*.localhost:*"}` },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: titleOf(matches.at(-1)?.staticData.page?.title, matches.at(-1)?.params) },
      // On an iPhone's home screen. The page is drawn under the status bar, whose words are black or white by what is
      // there (iOS 27.3). iOS keeps the style from when the page was put there. `--stack-window` in app.css goes with it.
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Veynode" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: `${BASE}manifest.webmanifest` },
      { rel: "icon", href: `${BASE}favicon.ico`, sizes: "32x32" },
      { rel: "apple-touch-icon", href: `${BASE}apple-touch-icon.png` },
    ],
  }),
  shellComponent: Document,
  component: App,
  errorComponent: AppError,
})

/** A page's title: a session's own when it shows one. The router sets it on a new page, the stack from then on. */
function titleOf(title: NonNullable<StaticDataRouteOption["page"]>["title"], params: { sessionId?: string } = {}) {
  const session = nodes.view().sessions.find(({ id }) => id === params.sessionId)
  return session?.title ?? (typeof title === "string" ? title : NOT_FOUND)
}

function Document({ children }: { children: ReactNode }) {
  return (
    // The scripts mark this element before React sees it.
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        {/* Without https a browser gives the page no keys. veynode.com itself does not lead there. */}
        {HOSTED && <script dangerouslySetInnerHTML={{ __html: 'if(!isSecureContext)location.protocol="https:"' }} />}
        <script dangerouslySetInnerHTML={{ __html: readTheme }} />
        <script dangerouslySetInnerHTML={{ __html: readScript }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

/**
 * The build writes the logo into each document. The pages come from the person's own computers over an
 * encrypted link, so only the browser ever draws them.
 *
 * The stack shows the pages, several at a time, so there is no `<Outlet />` here or in any route.
 */
function App() {
  const started = useHydrated()
  const [isSeen, setSeen] = useState(false)
  return (
    <MotionProvider>
      {started && <Live />}
      {!isSeen && <Splash started={started} onGone={() => setSeen(true)} />}
    </MotionProvider>
  )
}

/** Only the app of veynode.com has it: there the person may be signed in nowhere, or no computer lets them in yet. */
const Gate = HOSTED && later(async () => (await import("../features/gate/Gate")).Gate, <div data-slot="waiting-page" />)

const LinkMenu = later(async () => (await import("../features/bench/LinkMenu")).LinkMenu, null)

/** The window of `vn desktop` shows web pages itself, over the tabs they are in. */
const WebViews = later(async () => (await import("../features/bench/web/WebViews")).WebViews, null)

function Live() {
  const router = useRouter()
  const [navigator] = useState(() => createAppNavigator(router, { base: BASE, overlays }))
  const [queries] = useState(() => createQueryClient(tell))
  const askWhere = useSetAtom(askedLinkAtom)
  // A session may get another title while its page is open.
  const { places } = useNodes()
  useEffect(() => {
    for (const { node } of places) {
      node.apps.onLink = (url, sessionId) => askWhere({ url, sessionId })
      node.apps.onFail = (message) => toast.error(message)
    }
  }, [places, askWhere])
  useEffect(
    () =>
      followTheme(() => {
        for (const { node } of nodes.view().places) {
          node.apps.themeChanged()
          node.terminals.themeChanged()
        }
      }),
    [],
  )
  const { computers, browsers } = useNode()
  // A browser that asks for this computer is shown on each of its pages, over what is open there.
  const asking = browsers?.asking?.number
  useEffect(() => {
    if (asking === undefined || navigator.getState().overlays.some(({ param }) => param === asking)) return
    navigator.openOverlay("browser", { param: asking })
  }, [navigator, asking])
  useEffect(loadTheRest, [])
  useEffect(() => {
    const settle = () => nodes.view().places.forEach(({ node }) => void node.settle())
    window.addEventListener("pagehide", settle)
    return () => window.removeEventListener("pagehide", settle)
  }, [])
  return (
    <QueryClientProvider client={queries}>
      <StackProvider
        navigator={navigator}
        breakpoint={MOBILE_BREAKPOINT}
        title={({ notFound, stack }) => titleOf(notFound ? undefined : stack.at(-1)?.title, stack.at(-1)?.params)}
      >
        {Gate && computers.length === 0 ? <Gate /> : <Shell />}
        {windowBridge() && <WebViews />}
        <LinkMenu />
        <Toaster picture={ToastSticker} />
      </StackProvider>
    </QueryClientProvider>
  )
}
