import type { NoPicture } from "@veynode/protocol"

/** What stands in the place of a picture that cannot be seen. `failed`: nobody knows why, or there is no connection. */
export const NO_PICTURE: Record<NoPicture | "failed", string> = {
  missing: "Not there any more",
  format: "Cannot be shown",
  size: "Too large to show here",
  failed: "Could not be loaded",
}
