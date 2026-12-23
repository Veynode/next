import { Sticker, type StickerKind } from "@veynode/ui"

import type { Place } from "../data/nodes"
import { lookOf } from "./look"

/** Without a choice a computer looks like what it is, and the one the person sits at not like the others. */
export const usualComputer = ({ isHere, view }: Place): StickerKind =>
  view.hasDesktop === false ? "server" : isHere ? "laptop" : "monitor"

/** A computer's icon, wherever it is shown: the one it was given, or the usual one. */
export const ComputerIcon = ({ place, size }: { place: Place; size: number | "row" }) => (
  <Sticker {...lookOf(place.view.config.icon, usualComputer(place))} size={size} flat={false} />
)
