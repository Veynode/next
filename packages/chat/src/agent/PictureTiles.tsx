import type { Size } from "@veynode/protocol"
import { RoomPicture } from "@veynode/ui"
import { type CSSProperties, use } from "react"

import { columnsOf, rowOf, sizeAt, UNKNOWN } from "./picture-size"
import { DrawPictureContext, shownOf } from "./pictures"
import type { Picture as Drawn } from "./timeline"
import { useDensity } from "./use-density"

/** A picture was pressed, by its id in `picturesOf`. */
export type OnPicture = ((id: string) => void) | undefined

/** What the agent shows as pictures by themselves, not in its words, and what a tool gave. */
export function MadePictures({ pictures, onOpen }: { pictures: { id: string; image: Drawn }[]; onOpen: OnPicture }) {
  const density = useDensity()
  const { ratios, height } = rowOf(pictures.map(({ image }) => sizeAt(image, density)))
  const isGrid = pictures.length > 2
  const layout = isGrid ? { "--columns": columnsOf(pictures.length) } : { "--tile-height": height }
  return (
    <div data-slot="made-pictures">
      <div data-grid={isGrid || undefined} style={layout as CSSProperties}>
        {pictures.map(({ id, image }, i) => (
          <Picture
            key={id}
            id={id}
            image={image}
            unknown={UNKNOWN.made}
            style={isGrid ? undefined : { aspectRatio: ratios[i] }}
            onOpen={onOpen}
          />
        ))}
      </div>
    </div>
  )
}

/** What shows an element or a window, small at the head of its card. */
export function CardPicture(props: PictureProps) {
  return (
    <div data-slot="card-picture">
      <Picture {...props} />
    </div>
  )
}

type PictureProps = {
  id: string
  image: Drawn
  /** Its size, if nobody knows it. */
  unknown?: Size
  style?: CSSProperties | undefined
  onOpen: OnPicture
}

/** One in a tile. How they stand beside each other is in styles.css, and how high that is in picture-size.ts. */
export function Picture({ id, image, unknown = UNKNOWN.sent, style, onOpen }: PictureProps) {
  const size = sizeAt(image, useDensity()) ?? unknown
  const draw = use(DrawPictureContext)
  const room = { alt: "Picture", size }
  return (
    <button
      type="button"
      data-slot="picture-tile"
      data-picture={id}
      aria-label="Open the picture"
      style={style}
      onClick={() => onOpen?.(id)}
    >
      {image.named && draw ? draw(image.named, room) : <RoomPicture {...room} src={shownOf(image).src} />}
    </button>
  )
}
