import { GATEWAY, GATEWAY_BEFORE } from "@veynode/protocol"

/** Where this build is served: at `/`, but at `/next/` where app.veynode.com was before. */
export const BASE = import.meta.env.BASE_URL ?? "/"

/**
 * The page comes from a gateway, so it has no computer of its own: it reaches all of them through the relay. It has
 * the same build as a computer, and says so in the document. The build does not know it then: what it writes into a page
 * has to be the same for both.
 */
export const HOSTED =
  BASE !== "/" || (typeof document !== "undefined" && document.querySelector('meta[name="veynode-gateway"]') !== null)

/** Before the name of what this browser keeps. At veynode.com the website and the Veynode before have names there too. */
export const KEPT_AS = BASE === "/" ? "veynode-" : "veynode-next-"

/** Where Veynode is now, on a page of the address it had before. That one goes on, for who is signed in there. */
export const MOVED_TO =
  typeof location !== "undefined" && location.origin + BASE === `${GATEWAY_BEFORE}/` ? GATEWAY : undefined

/** What the address bar of this browser shows of where the page is. */
export const pageHost = (): string => location.host
