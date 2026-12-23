import {
  type ContentBlock,
  type Params,
  type PicturePart,
  pictureName,
  type SessionEvent,
  type SessionState,
  type Size,
  withoutPicture,
} from "@veynode/protocol";

import type { Log } from "./log";

type Image = Extract<ContentBlock, { type: "image" }>;

/** So many bytes go at once: on a slow line what else is asked meanwhile gets its turn between two of them. */
const PART = 256 * 1024;

/** Entries of a log with the larger pictures by their names, as a page gets them. */
export const withoutPictures = (events: SessionEvent[]): SessionEvent[] =>
  events.map((event) => {
    if (event.type === "prompt") return { ...event, content: event.content.map(withoutPicture) };
    if (event.type !== "update" || event.update.sessionUpdate !== "agent_message_chunk") return event;
    const content = withoutPicture(event.update.content);
    return content === event.update.content ? event : { ...event, update: { ...event.update, content } };
  });

/** The same for the prompts that wait. */
export const withoutPicturesIn = <T extends Partial<SessionState>>(state: T): T =>
  state.queue
    ? { ...state, queue: state.queue.map(({ id, content }) => ({ id, content: content.map(withoutPicture) })) }
    : state;

/** The picture with this name, in the log or in a prompt that waits. */
export function pictureIn(log: Log, queue: SessionState["queue"], name: string): Image {
  const isIt = (block: ContentBlock): block is Image => block.type === "image" && pictureName(block.data) === name;
  const said = log.withPicture(name);
  const inLog =
    said?.type === "prompt"
      ? said.content
      : said?.type === "update" && said.update.sessionUpdate === "agent_message_chunk"
        ? [said.update.content]
        : [];
  const picture = [...queue.flatMap(({ content }) => content), ...inLog].find(isIt);
  if (!picture) throw new Error("This picture is not in the chat any more");
  return picture;
}

type Part = { mimeType: string; part: Buffer };

/** The next part of it, and how much there is of all of it. */
export async function partOf(
  { mimeType, data }: Image,
  { within, from }: Pick<Params<"session/picture">, "within" | "from">,
): Promise<PicturePart & Part> {
  const picture = Buffer.from(data, "base64");
  // A copy comes whole: who asks for more has got the beginning of the picture itself.
  const copy = within && from === 0 ? await copyOf(mimeType, picture, within) : undefined;
  if (copy) return { ...copy, bytes: copy.part.length };
  return { mimeType, part: picture.subarray(from, from + PART), bytes: picture.length };
}

/** A copy that is no larger than this. None if it would weigh more or stand still, or if nobody can read the picture. */
async function copyOf(mimeType: string, picture: Buffer, { width, height }: Size): Promise<Part | undefined> {
  if (moves(picture)) return undefined;
  // What is no photo has small print and may be transparent.
  const type = mimeType === "image/jpeg" ? "jpeg" : "webp";
  const quality = type === "jpeg" ? 80 : 90;
  const image = new Bun.Image(picture).resize(width, height, { fit: "inside", withoutEnlargement: true });
  const part = await image[type]({ quality })
    .buffer()
    .catch(() => picture);
  return part.length < picture.length ? { mimeType: `image/${type}`, part } : undefined;
}

/** A copy would stand still. */
function moves(bytes: Buffer): boolean {
  const has = (name: string, at: number) => bytes.toString("latin1", at, at + name.length) === name;
  if (has("GIF8", 0)) return true;
  if (has("WEBPVP8X", 8)) return (bytes[20]! & 2) !== 0;
  const animation = has("PNG", 1) ? bytes.indexOf("acTL") : -1;
  return animation > 0 && animation < bytes.indexOf("IDAT");
}
