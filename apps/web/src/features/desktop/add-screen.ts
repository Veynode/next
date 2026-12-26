import { unsent } from "../../data/unsent"
import type { Box } from "../../shell/pad/view"
import type { ChatBeside } from "./shortcuts"

const QUALITY = 0.92

async function cut(picture: Blob, { x, y, width, height }: Box): Promise<Blob> {
  const all = await createImageBitmap(picture)
  const [left, top] = [Math.round(x), Math.round(y)]
  const canvas = document.createElement("canvas")
  canvas.width = Math.min(Math.round(width), all.width - left)
  canvas.height = Math.min(Math.round(height), all.height - top)
  if (canvas.width === all.width && canvas.height === all.height) {
    all.close()
    return picture
  }
  canvas.getContext("2d")!.drawImage(all, -left, -top)
  all.close()
  return await new Promise((done, fail) => {
    canvas.toBlob((made) => (made ? done(made) : fail(new Error("There is no picture yet"))), picture.type, QUALITY)
  })
}

/**
 * A picture of the screen goes along with the next words in the chat, and the person with it. `asSeen`: only what they
 * see of it, where they have made it larger.
 */
export async function addScreen(chat: ChatBeside, asSeen = false): Promise<void> {
  const seen = chat.seen()
  const all = await chat.picture()
  const made = asSeen && seen ? await cut(all, seen.part) : all
  const from = seen && { ...seen.place, phone: "leads" as const }
  await unsent.addMade(chat.id, new File([made], "Screen.jpg", { type: made.type }), from)
}
