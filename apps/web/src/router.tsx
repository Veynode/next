import { createRouter } from "@tanstack/react-router"

import { BASE } from "./data/hosted"
import { routeTree } from "./routeTree.gen"

export function getRouter() {
  return createRouter({ basepath: BASE, routeTree, parseSearch, stringifySearch })
}

/** Plain search parameters, not the router's JSON ones: the stack lists open sheets as `?sheet=a&sheet=b`. */
function parseSearch(search: string): Record<string, string | string[]> {
  const params = new URLSearchParams(search)
  return Object.fromEntries(
    [...new Set(params.keys())].map((key) => {
      const values = params.getAll(key)
      return [key, values.length > 1 ? values : (values[0] ?? "")]
    }),
  )
}

function stringifySearch(search: Record<string, unknown>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(search))
    for (const one of Array.isArray(value) ? value : [value]) if (one != null) params.append(key, String(one))
  const text = params.toString()
  return text && `?${text}`
}
