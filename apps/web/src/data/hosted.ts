/** Where this build is served: at `/next/` by veynode.com, and at `/` by a computer or by a gateway of one's own. */
export const BASE = import.meta.env.BASE_URL ?? "/"

/**
 * The page comes from a gateway, so it has no computer of its own: it reaches all of them through the relay. A gateway of
 * one's own has the same build as a computer, and says so in the document. The build does not know it then: what it
 * writes into a page has to be the same for both.
 */
export const HOSTED =
  BASE !== "/" || (typeof document !== "undefined" && document.querySelector('meta[name="veynode-gateway"]') !== null)

/** Before the name of what this browser keeps. At veynode.com the website and the Veynode before have names there too. */
export const KEPT_AS = BASE === "/" ? "veynode-" : "veynode-next-"

/** What the address bar of this browser shows of where the page is. */
export const pageHost = (): string => location.host
