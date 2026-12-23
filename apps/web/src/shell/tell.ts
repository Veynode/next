import { toast } from "@veynode/ui"

import { Disconnected } from "../data/link"

/** Tells the person what failed. A computer that cannot be reached is shown as one. */
export const tell = (error: Error): void =>
  toast.error(error.message, { sticker: error instanceof Disconnected ? "laptop" : undefined })
