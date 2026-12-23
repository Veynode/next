/** Where this build is served: at `/` by the node on a person's computer, or at `/next/` by veynode.com. */
export const BASE = import.meta.env.BASE_URL ?? "/"

/** It comes from veynode.com, so it has no computer of its own: it reaches all of them through the relay. */
export const HOSTED = BASE !== "/"
