import type { ContentBlock, ToolCallContent } from "./acp";

export type Size = { width: number; height: number };

/**
 * A photo of a phone is some MB, a chat has many, and each page that opens it would get all of them before it shows a
 * word. So it gets what a picture is called and how large it is, and the picture with `session/picture` once it is about
 * to be seen.
 */

/** One that is no longer than this in base64 goes along: asked for by itself it would only come later. */
const SMALL = 16_000;

/** What a page knows of a picture that is not here. The size is not there for a picture nobody can read. */
export type NamedPicture = { name: string } & Partial<Size>;

/**
 * What a picture is called: how long it is, some of its middle and its end, where a PNG has the sum of all of it. That
 * two pictures of one chat have the same name is next to impossible. A page knows by it that the one it has just sent
 * has come back.
 */
export function pictureName(data: string): string {
  const middle = data.length >> 1;
  return [data.length.toString(36), data.slice(middle, middle + 16), data.slice(-40)].join("-");
}

type Meta = { picture?: NamedPicture; sizes?: LinkedSizes; video?: VideoLook } | undefined;

/** What it is called when it is not here. */
export const namedPictureOf = (block: ContentBlock): NamedPicture | undefined =>
  (block._meta?.veynode as Meta)?.picture;

/** Why there is nothing to see of a picture on the disk: it is not there, is none, or is too large to be drawn. */
export type NoPicture = "missing" | "format" | "size";

/**
 * How large the pictures are that an answer shows from the disk, by their paths (`linkedPicture`). It comes with the
 * words, so that a page has the room for each before the picture. Null: only reading all of it would tell. One that is
 * not in here is not to be asked for without a press.
 */
export type LinkedSizes = { [path: string]: Size | { why: NoPicture } | null };

export const linkedSizesOf = (block: ContentBlock): LinkedSizes | undefined => (block._meta?.veynode as Meta)?.sizes;

export const withLinkedSizes = <T extends ContentBlock>(block: T, sizes: LinkedSizes): T => ({
  ...block,
  _meta: { ...block._meta, veynode: { ...(block._meta?.veynode as Meta), sizes } },
});

/** How large the pictures of a video are, in px, and how long it is. */
export type VideoLook = Size & { seconds?: number };

/** Of a file that was sent or shown: the node says it with the entry, so that a page has the room for a picture of it. */
export const videoLookOf = (block: ContentBlock): VideoLook | undefined => (block._meta?.veynode as Meta)?.video;

export const withVideoLook = <T extends ContentBlock>(block: T, video: VideoLook): T => ({
  ...block,
  _meta: { ...block._meta, veynode: { ...(block._meta?.veynode as Meta), video } },
});

/** A larger picture by its name. Any other block stays as it is. */
export function withoutPicture(block: ContentBlock): ContentBlock {
  if (block.type !== "image" || block.data.length <= SMALL) return block;
  const picture: NamedPicture = { name: pictureName(block.data), ...pictureSize(block.data) };
  return { ...block, data: "", _meta: { ...block._meta, veynode: { picture } } };
}

type Image = Extract<ContentBlock, { type: "image" }>;

/** In what a call brought back, a picture that the chat shows. One of Veynode's own tools gave it, or the agent read it. */
export const stepPicture = (content: Image): ToolCallContent => ({
  type: "content",
  content,
  _meta: { veynode: { shown: true } },
});

/** The picture, if this part is such a one. Those of other tools are for the agent alone. */
export const stepPictureOf = (part: ToolCallContent): Image | undefined =>
  part.type === "content" && part.content.type === "image" && (part._meta?.veynode as { shown?: true })?.shown
    ? part.content
    : undefined;

/**
 * How large a picture is, from its first bytes: PNG, JPEG, GIF and WebP. Undefined for others and for one that is
 * broken. The browser knows only once it has read the whole picture, which is after it is drawn.
 */
export const pictureSize = (base64: string): Size | undefined =>
  sizeIn((i) => {
    const at = Math.floor(i / 3) * 4;
    return atob(base64.slice(at, at + 4)).charCodeAt(i % 3);
  });

/** Throws, or is NaN, where there is none. */
type Bytes = (index: number) => number;

/** The same of one that is somewhere else, such as on the disk. Few of its bytes are asked for. */
export function sizeIn(byte: Bytes): Size | undefined {
  try {
    return read(byte);
  } catch {
    return undefined;
  }
}

function read(byte: Bytes): Size | undefined {
  const big = (i: number) => byte(i) * 256 + byte(i + 1);
  const little = (i: number) => byte(i) + byte(i + 1) * 256;
  const name = (i: number) => String.fromCharCode(byte(i), byte(i + 1), byte(i + 2), byte(i + 3));
  const size = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : undefined);

  if (name(0) === "\x89PNG") return size(big(16) * 65536 + big(18), big(20) * 65536 + big(22));
  if (name(0) === "GIF8") return size(little(6), little(8));
  if (name(0) === "RIFF" && name(8) === "WEBP") {
    if (name(12) === "VP8 ") return size(little(26) & 0x3fff, little(28) & 0x3fff);
    if (name(12) === "VP8L")
      return size(1 + (little(21) & 0x3fff), 1 + ((byte(22) >> 6) | (byte(23) << 2) | ((byte(24) & 15) << 10)));
    if (name(12) === "VP8X") return size(1 + little(24) + byte(26) * 65536, 1 + little(27) + byte(29) * 65536);
  }
  if (big(0) !== 0xffd8) return undefined;
  let turned: boolean | undefined;
  for (let i = 2; byte(i) === 0xff; i += 2 + big(i + 2)) {
    // There may be more of them before it.
    while (byte(i + 1) === 0xff) i++;
    const marker = byte(i + 1);
    // Only the first says so. A file made for it has thousands, and each would take a while.
    if (marker === 0xe1 && turned === undefined && name(i + 4) === "Exif") turned = isTurned(byte, i + 10);
    // A frame header (SOF), which has the size. C4, C8 and CC are something else.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return turned ? size(big(i + 5), big(i + 7)) : size(big(i + 7), big(i + 5));
  }
  return undefined;
}

/** What a camera says of a photo is some dozens of them. */
const MOST_ENTRIES = 1000;

/** Whether a photo lies on its side in the file. Browsers turn it. */
function isTurned(byte: Bytes, start: number): boolean {
  const small = byte(start) === 0x49;
  const two = (i: number) => (small ? byte(i) + byte(i + 1) * 256 : byte(i) * 256 + byte(i + 1));
  const four = (i: number) => (small ? two(i) + two(i + 2) * 65536 : two(i) * 65536 + two(i + 2));
  const entries = start + four(start + 4);
  const count = Math.min(two(entries), MOST_ENTRIES);
  for (let n = 0, i = entries + 2; n < count; n++, i += 12) if (two(i) === 0x0112) return two(i + 8) >= 5;
  return false;
}
