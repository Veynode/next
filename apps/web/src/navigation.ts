/**
 * Where TanStack Start and the page stack meet. The files in `routes/` are the one route table: each
 * page says in `staticData.page` where it goes on a wide screen and how it enters on a phone. The
 * stack is built from them, moves on the router's own history, and is what every page navigates with.
 */
import type { AnyRouter, RouterHistory } from "@tanstack/react-router"
import {
  createNavigator,
  defineRoutes,
  type Navigator,
  type OverlayConfig,
  type RouteConfig,
  routerHistory,
} from "@veynode/navigation"
import { useNavigator } from "@veynode/navigation/react"

import type { FileRoutesByFullPath } from "./routeTree.gen"

/** The regions the wide frame has (shell/Shell.tsx). A page in any other would not be shown. */
export type Slot = "list" | "main" | "bench"

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /** Makes the route a page of the stack. */
    page?: Omit<RouteConfig, "path" | "view" | "slot"> & { readonly slot?: Slot }
  }
}

/** `/s/$sessionId` as the stack writes it: `/s/:sessionId`. */
type StackPath<P extends string> = P extends `${infer Head}$${infer Rest}` ? `${Head}:${StackPath<Rest>}` : P

/** A page's name is its route's path, as everywhere in TanStack Router. */
export type PageName = Extract<keyof FileRoutesByFullPath, string>
export type AppNavigator = Navigator<{ [P in PageName]: { readonly path: StackPath<P> } }>

/** The app's navigator, with typed page names and parameters. */
export const useAppNavigator = () => useNavigator<AppNavigator>()

export function createAppNavigator(
  router: AnyRouter,
  {
    history = router.history,
    base = "/",
    overlays = {},
  }: { history?: RouterHistory; base?: string; overlays?: Record<string, OverlayConfig> } = {},
): AppNavigator {
  const pages: Record<string, RouteConfig> = {}
  for (const route of Object.values<AnyRouter["routeTree"]>(router.routesById)) {
    const page = route.options.staticData?.page
    if (page)
      pages[route.fullPath] = { ...page, path: route.fullPath.replaceAll("$", ":"), view: route.options.component }
  }
  const navigator = createNavigator(defineRoutes(pages, { overlays }), {
    history: routerHistory(history, base.slice(0, -1)),
    // Up to 0.2.0-beta.6 a phone had what it opened from Overview at an address under that.
    // Up to 0.2.0-beta.8 the screen of a computer was a page under Overview and the list, and is now a tab.
    redirect: ({ path, search, notFound }) =>
      !notFound
        ? undefined
        : path.startsWith("/overview/")
          ? path.slice(HOME.length) + (search && `?${search}`)
          : path.startsWith("/computers/")
            ? GLOBAL
            : undefined,
  })
  return navigator as unknown as AppNavigator
}

/** The page a wide screen opens beside the list when no other is. A phone opens on the list, which has there what Overview has. */
export const HOME = "/overview"

export const NOT_FOUND = "Page not found"

/** The pages of a session. */
export const sessionPages = {
  session: "/s/$sessionId",
  bench: "/s/$sessionId/bench",
  computer: "/s/$sessionId/computers/$computerId",
} as const satisfies Record<string, PageName>

type Named = { readonly name: string }

export const isSession = ({ name }: Named) => name === sessionPages.session

export const isBench = ({ name }: Named) => name === sessionPages.bench

/** The page of the tabs that belong to no chat. */
export const GLOBAL = "/tabs" satisfies PageName

export const isGlobal = ({ name }: Named) => name === GLOBAL

/** The parts of Settings. On a phone each is a page, on a wide screen one of the dialog `settings`: see shell/use-fit.ts. */
export const settingsPages = {
  appearance: "/settings/appearance",
  notifications: "/settings/notifications",
  account: "/settings/account",
  computers: "/settings/computers",
  agents: "/settings/agents",
  "computer-use": "/settings/computer-use",
  web: "/settings/web",
  servers: "/settings/servers",
} as const satisfies Record<string, PageName>
export type SettingsPart = keyof typeof settingsPages

export const isSettingsPart = (name: string | undefined): name is SettingsPart =>
  name !== undefined && Object.hasOwn(settingsPages, name)

/** One of the computers in Settings. The dialog of a wide screen has it as `computers/<key>`. */
export const COMPUTER_SETTINGS = "/settings/computers/$computerId" satisfies PageName

const OF_COMPUTER = "computers/"
export const computerParam = (key: string): string => OF_COMPUTER + key
/** The computer that the dialog `settings` shows, if it shows one. */
export const computerOfParam = (param: string | undefined): string | undefined =>
  param?.startsWith(OF_COMPUTER) ? param.slice(OF_COMPUTER.length) : undefined

/**
 * Pages that a wide screen has in its sidebar and a phone in Settings, with their address there: the way back from a
 * page follows from its address, and leads to where it was opened. See `usePageHere` of shell/use-fit.ts.
 */
export const pagesInSettings = {
  "/running": "/settings/running",
  "/scheduled": "/settings/scheduled",
  "/scheduled/$taskId": "/settings/scheduled/$taskId",
} as const satisfies Partial<Record<PageName, PageName>>
