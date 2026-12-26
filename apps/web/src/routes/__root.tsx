import { QueryClientProvider } from "@tanstack/react-query"
import {
  createRootRoute,
  HeadContent,
  Scripts,
  type StaticDataRouteOption,
  useHydrated,
  useRouter,
} from "@tanstack/react-router"
import { useAtomValue, useSetAtom } from "jotai"
import { type ReactNode, useEffect, useState } from "react"
import { StackProvider } from "@veynode/navigation/react"
import { NO_ZOOM } from "@veynode/protocol"
import { MOBILE_BREAKPOINT, MotionProvider, toast, Toaster, ToastSticker } from "@veynode/ui"

import appCss from "../app.css?url"
import { BASE, HOSTED } from "../data/hosted"
import { mailedLink } from "../data/mailed-link"
import { nodes, useNode, useNodes } from "../data/node"
import { windowBridge } from "../data/web"
import { createQueryClient } from "../data/queries"
import { askedLinkAtom } from "../features/bench/asked-link"
import { createAppNavigator, NOT_FOUND } from "../navigation"
import { overlays } from "../overlays"
import { unsavedCode } from "../shell/account"
import { useAppMicrophones } from "../shell/app-microphones"
import { AppError } from "../shell/Page"
import { later, loadTheRest } from "../shell/later"
import { Shell } from "../shell/Shell"
import { readScript, Splash } from "../shell/Splash"
import { tell } from "../shell/tell"
import { followTheme, readTheme, setAppearance } from "../shell/theme"

const Keys = later(async () => (await import("../features/agents/Keys")).Keys, null)

export const Route = createRootRoute({
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      // Nobody zooms it with two fingers, nor does iOS for a field with small letters. For the first see `NO_ZOOM` too.
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover",
      },
      {
        name: "description",
        content: "Your coding agents, terminals and desktops, on all your computers, in one place.",
      },
      // At veynode.com search engines are for the website: here is nothing to read before the person signs in.
      ...(BASE !== "/" ? [{ name: "robots", content: "noindex" }] : []),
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
        {BASE !== "/" && (
          <script dangerouslySetInnerHTML={{ __html: 'if(!isSecureContext)location.protocol="https:"' }} />
        )}
        <script dangerouslySetInnerHTML={{ __html: NO_ZOOM }} />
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
      {started && <Live isSeen={isSeen} />}
      {!isSeen && <Splash started={started} onGone={() => setSeen(true)} />}
    </MotionProvider>
  )
}

/** Only a gateway's page has it: there the person may not be signed in, or have no computer yet. */
const Gate = HOSTED && later(async () => (await import("../features/gate/Gate")).Gate, <div data-slot="waiting-page" />)

const CarriedTab = later(async () => (await import("../features/bench/CarriedTab")).CarriedTab, null)

const LinkMenu = later(async () => (await import("../features/bench/LinkMenu")).LinkMenu, null)

const Notices = later(async () => (await import("../shell/notices")).Notices, null)

/** The window of `vn desktop` shows web pages itself, over the tabs they are in. */
const WebViews = later(async () => (await import("../features/bench/web/WebViews")).WebViews, null)

/** `isSeen`: the logo has made way for the page. */
function Live({ isSeen }: { isSeen: boolean }) {
  const router = useRouter()
  const [navigator] = useState(() => createAppNavigator(router, { base: BASE, overlays }))
  const [queries] = useState(() => createQueryClient(tell))
  const askWhere = useSetAtom(askedLinkAtom)
  // A session may get another title while its page is open.
  const { places } = useNodes()
  useEffect(() => {
    for (const { node } of places) {
      node.apps.onLink = (url, sessionId, server) => askWhere({ url, sessionId, server })
      node.apps.onFail = (message) => toast.error(message)
      node.onAppearance = setAppearance
    }
  }, [places, askWhere])
  useAppMicrophones(navigator)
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
  const { computers } = useNode()
  // Each has to be seen to its end, also by whoever is signed in and has computers.
  const isLed = useAtomValue(mailedLink) !== undefined
  // Shown now, or never seen to be saved.
  const hasUnsavedCode = useAtomValue(unsavedCode) !== undefined
  const isAtGate = HOSTED && (computers.length === 0 || isLed || hasUnsavedCode)
  // On a slow line the rest would hold up the sign-in, which needs none of it.
  const wantsRest = !isAtGate || isSeen
  // The font of code (`--font-mono`), before a talk is drawn: when it comes later, the heights of all rows are worked out
  // again. The sign-in asks for it too: whether the page is that is known only when a kept talk may be drawn already.
  useEffect(() => void document.fonts.load('14px "JetBrains Mono Variable"').catch(() => {}), [])
  useEffect(() => {
    if (wantsRest) void loadTheRest()
  }, [wantsRest])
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
        {Gate && isAtGate ? (
          <Gate />
        ) : (
          <>
            <Shell />
            <Keys />
          </>
        )}
        {windowBridge() && <WebViews />}
        <LinkMenu />
        <Notices />
        <CarriedTab />
        <Toaster picture={ToastSticker} />
      </StackProvider>
    </QueryClientProvider>
  )
}
