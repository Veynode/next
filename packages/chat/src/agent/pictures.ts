import type { LinkedSizes, NamedPicture, Size } from "@veynode/protocol"
import type { RoomPictureProps, ViewerPicture } from "@veynode/ui"
import { createContext, type ReactNode } from "react"

import { type Attachment, type ImageContent, withPictures } from "./attachments"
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

type UnsentPicture = ViewerPicture & { path?: string }
/** Those in a composer that are not sent. One that is only named has its `path` on the chat's computer instead of a `src`. */
export function unsentPicturesOf(attached: Attachment[]): UnsentPicture[] {
  return attached.flatMap((one, i): UnsentPicture[] => {
    const own = { name: one.name, alt: one.name }
    const path = picturePathOf(one)
    if (path !== undefined) return [{ ...own, id: unsentId(i), path }]
    return imagesOf(one).map((image, k) => ({ ...own, id: partId(i, k), ...shownOf(image) }))
  })
}
/** Whether it can be looked at and drawn on, also one that goes as a file. */
export const isPictured = (one: Attachment) => picturePathOf(one) !== undefined || imagesOf(one).length > 0
const partId = (index: number, part: number) => (part === 0 ? unsentId(index) : `${unsentId(index)}.${part}`)

/** What every browser draws. The models do not look at all of it, or it is too large for them: then it is a file. */
const DRAWABLE = /^image\/(png|jpeg|gif|webp|avif|bmp|svg\+xml)$/
const PICTURE_PATH = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i

const picturePathOf = ({ content }: Attachment) =>
  content.type === "path" && PICTURE_PATH.test(content.path) ? content.path : undefined

function imagesOf({ content, pictures = [] }: Attachment): ImageContent[] {
  if (content.type === "image") return [content]
  if (content.type !== "file" || !content.mimeType || !DRAWABLE.test(content.mimeType)) return pictures
  return [{ type: "image", data: content.data, mimeType: content.mimeType }]
}

/**
 * Another picture takes the place of the one with this id. Answers which one that was in, and what it is now. One that
 * is only named stays beside it, so that the agent knows which file is meant.
 */
export function drawnOver(
  attached: Attachment[],
  id: string,
  made: Attachment[],
): [Attachment, Attachment[]] | undefined {
  for (const [i, one] of attached.entries()) {
    if (picturePathOf(one) !== undefined && unsentId(i) === id) return [one, [one, ...made]]
    const images = imagesOf(one)
    const part = images.findIndex((_, k) => partId(i, k) === id)
    if (part < 0) continue
    const parts = images.flatMap((content, k) => (k === part ? made : [{ name: one.name, size: 0, content }]))
    return [one, one.pictures ? withPictures(one, parts) : made]
  }
  return undefined
}
