import type { Size } from "@veynode/protocol";

/** One that weighs more is copied even if the copy stands still. */
const MUCH = 1024 * 1024;
/** Of what nobody asked for in full no more is sent: nothing else gets through to the page until it is there. */
const MOST_BYTES = 3 * MUCH;
/** Each takes four bytes while a copy is made or the picture is drawn. A phone's largest photos have fewer. */
export const MOST_PIXELS = 50_000_000;

type Picture = { mimeType: string; bytes: Buffer };

/**
 * What a page may show of a picture without a press: a copy no larger than this, or the picture itself if that is less
 * to send. Or why there is none: it is too large, or it is no picture.
 */
export async function shownOf(
  mimeType: string,
  picture: Buffer,
  within: Size,
): Promise<(Picture & { of: Size }) | "format" | "size"> {
  const about = await new Bun.Image(picture).metadata().catch(() => undefined);
  if (!about) return "format";
  const { width, height } = about;
  if (width * height > MOST_PIXELS) return "size";
  // Some that a browser draws cannot be copied here, and some copies would weigh more.
  const shown = (await copyOf(mimeType, picture, within, picture.length > MUCH)) ?? { mimeType, bytes: picture };
  return shown.bytes.length > MOST_BYTES ? "size" : { ...shown, of: { width, height } };
}

/**
 * A copy that is no larger than this. None if it would weigh more, or if nobody can read the picture, or if it would
 * stand still where the picture does not, unless that `mayStandStill`.
 */
export async function copyOf(
  mimeType: string,
  picture: Buffer,
  { width, height }: Size,
  mayStandStill = false,
): Promise<Picture | undefined> {
  if (!mayStandStill && moves(picture)) return undefined;
  // What is no photo has small print and may be transparent.
  const type = mimeType === "image/jpeg" ? "jpeg" : "webp";
  const quality = type === "jpeg" ? 80 : 90;
  const image = new Bun.Image(picture).resize(width, height, { fit: "inside", withoutEnlargement: true });
  const bytes = await inTurn(() => image[type]({ quality }).buffer()).catch(() => picture);
  return bytes.length < picture.length ? { mimeType: `image/${type}`, bytes } : undefined;
}

/** One after the other, for the memory they take. */
function inTurn<T>(make: () => Promise<T>): Promise<T> {
  const made = last.then(make, make);
  last = made;
  return made;
}
let last: Promise<unknown> = Promise.resolve();

/** A copy would stand still. */
function moves(bytes: Buffer): boolean {
  const has = (name: string, at: number) => bytes.toString("latin1", at, at + name.length) === name;
  if (has("GIF8", 0) || has("ftypavis", 4)) return true;
  if (has("WEBPVP8X", 8)) return (bytes[20]! & 2) !== 0;
  const animation = has("PNG", 1) ? bytes.indexOf("acTL") : -1;
  return animation > 0 && animation < bytes.indexOf("IDAT");
}
