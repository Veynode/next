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
  })
  return navigator as unknown as AppNavigator
}

/** The page a wide screen opens beside the list when no other is. A phone opens on the list itself. */
export const HOME = "/overview"

export const NOT_FOUND = "Page not found"

/**
 * The pages of a session. They have an address under each page that leads to it, so that the way back is to that one:
 * the list, which is "/", or Overview.
 */
export const sessionPages = {
  list: {
    session: "/s/$sessionId",
    bench: "/s/$sessionId/bench",
    computer: "/s/$sessionId/computers/$computerId",
  },
  overview: {
    session: "/overview/s/$sessionId",
    bench: "/overview/s/$sessionId/bench",
    computer: "/overview/s/$sessionId/computers/$computerId",
  },
} as const satisfies Record<string, Record<string, PageName>>

type Named = { readonly name: string }

/** Those that stand on the same page as what is open. */
export const sessionPagesIn = (stack: readonly Named[]) =>
  stack.some(({ name }) => name === "/overview") ? sessionPages.overview : sessionPages.list

export const isSession = ({ name }: Named) =>
  name === sessionPages.list.session || name === sessionPages.overview.session

export const isBench = ({ name }: Named) => name === sessionPages.list.bench || name === sessionPages.overview.bench

/** The page of the tabs that belong to no chat. Its two addresses are for the same reason. */
export const globalPages = { list: "/tabs", overview: "/overview/tabs" } as const satisfies Record<string, PageName>

export const globalPageIn = (stack: readonly Named[]) =>
  stack.some(({ name }) => name === "/overview") ? globalPages.overview : globalPages.list

export const isGlobal = ({ name }: Named) => name === globalPages.list || name === globalPages.overview

/** The parts of Settings. On a phone each is a page, on a wide screen one of the dialog `settings`: see shell/use-fit.ts. */
export const settingsPages = {
  appearance: "/settings/appearance",
  account: "/settings/account",
  computers: "/settings/computers",
  agents: "/settings/agents",
  "computer-use": "/settings/computer-use",
  web: "/settings/web",
  apps: "/settings/apps",
  servers: "/settings/servers",
} as const satisfies Record<string, PageName>
export type SettingsPart = keyof typeof settingsPages

export const isSettingsPart = (name: string | undefined): name is SettingsPart =>
  name !== undefined && Object.hasOwn(settingsPages, name)
