import type { LinkedSizes, NamedPicture, Size } from "@veynode/protocol"
import type { RoomPictureProps, ViewerPicture } from "@veynode/ui"
import { createContext, type ReactNode } from "react"

import { type Attachment, withPictures } from "./attachments"
import { ownSize } from "./picture-size"
import type { Picture, Timeline } from "./timeline"

/** A picture's id in its chat: the item it is in, and which of the item's it is. */
export const pictureId = (itemId: string, index = 0) => `${itemId}.${index}`

const UNSENT = "unsent"
export const unsentId = (index: number) => pictureId(UNSENT, index)
export const isUnsent = (id: string) => id.startsWith(`${UNSENT}.`)

/** Draws a picture that is not here, with all that a `RoomPicture` has besides its `src`. */
export type DrawPicture = (picture: NamedPicture, room: RoomPictureProps) => ReactNode

export const DrawPictureContext = createContext<DrawPicture | null>(null)

/** A picture that an answer shows from the disk, and what the node said of it with the words. */
export type LinkedPicture = { path: string; address: string; name: string; told: LinkedSizes[string] }

/** Draws one. It is on a line of its own, with the room for `told` (see `response-picture` in ai.css). */
export type DrawLinkedPicture = (picture: LinkedPicture) => ReactNode

export const DrawLinkedPictureContext = createContext<DrawLinkedPicture | null>(null)

/** Draws a picture out of a video on the disk, by its path, over all of the room it is in. Nothing while there is none. */
export type DrawPoster = (path: string) => ReactNode

export const DrawPosterContext = createContext<DrawPoster | null>(null)

/** Draws the player of a video on the disk, in the same room. `pressed`: just now, so it goes on from where it was. Else it waits there. */
export type DrawVideo = (path: string, pressed: boolean) => ReactNode

export const DrawVideoContext = createContext<DrawVideo | null>(null)

/** Opens a video or a sound that was sent, by its path. */
export const OpenMediaContext = createContext<((path: string) => void) | null>(null)

type Shown = Partial<Size> & { src?: string | undefined }
/** A picture stays the same object, and its address is as long as the picture: written once. */
const shown = new WeakMap<Picture, Shown>()

export function shownOf(picture: Picture): Shown {
  const known = shown.get(picture)
  if (known) return known
  const src = picture.named ? undefined : `data:${picture.mimeType};base64,${picture.data}`
  const made = { src, ...ownSize(picture) }
  shown.set(picture, made)
  return made
}

const extensionOf = ({ mimeType }: Picture) => /^image\/([a-z]+)/.exec(mimeType)?.[1] ?? "png"

/** All pictures of a session, in the order of the talk. One that is not here has its name instead of a `src`. */
export function picturesOf({ items }: Timeline): (ViewerPicture & Pick<Picture, "named">)[] {
  return items
    .flatMap((item) => {
      const pictures =
        item.kind === "prompt"
          ? item.images
          : item.kind === "image"
            ? [item.image]
            : item.kind === "tool"
              ? (item.pictures ?? [])
              : []
      return pictures.map((picture, i) => ({ id: pictureId(item.id, i), picture }))
    })
    .map(({ id, picture }, i) => {
      const name = `picture-${i + 1}.${extensionOf(picture)}`
      return { id, name, alt: `Picture ${i + 1}`, ...shownOf(picture), named: picture.named }
    })
}

/** Those in a composer that are not sent. */
export function unsentPicturesOf(attached: Attachment[]): ViewerPicture[] {
  return attached.flatMap((one, i) =>
    imagesOf(one).map((image, k) => ({ id: partId(i, k), name: one.name, alt: one.name, ...shownOf(image) })),
  )
}
const partId = (index: number, part: number) => (part === 0 ? unsentId(index) : `${unsentId(index)}.${part}`)
const imagesOf = ({ content, pictures = [] }: Attachment) => (content.type === "image" ? [content] : pictures)

/** Another picture takes the place of the one with this id. Answers which one that was in, and what it is now. */
export function drawnOver(
  attached: Attachment[],
  id: string,
  made: Attachment[],
): [Attachment, Attachment[]] | undefined {
  for (const [i, one] of attached.entries()) {
    const images = imagesOf(one)
    const part = images.findIndex((_, k) => partId(i, k) === id)
    if (part < 0) continue
    const parts = images.flatMap((content, k) => (k === part ? made : [{ name: one.name, size: 0, content }]))
    return [one, one.pictures ? withPictures(one, parts) : made]
  }
  return undefined
}
