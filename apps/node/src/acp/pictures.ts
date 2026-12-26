import {
  type ContentBlock,
  linkedPicture,
  type LinkedSizes,
  linksIn,
  mediaType,
  type Params,
  type PicturePart,
  pictureName,
  type SessionEvent,
  type SessionUpdate,
  type SessionState,
  stepPictureOf,
  withLinkedSizes,
  withoutPicture,
  withVideoLook,
} from "@veynode/protocol";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { isElsewhere } from "../bench/elsewhere";
import { copyOf } from "../bench/picture-copy";
import { sizeOnDisk } from "../bench/picture-size";
import { videoOnDisk } from "../bench/video-size";
import type { Log } from "./log";
import { parentOf } from "./outline";

type Image = Extract<ContentBlock, { type: "image" }>;

/** So many bytes go at once: on a slow line what else is asked meanwhile gets its turn between two of them. */
const PART = 256 * 1024;

/** So many pictures of one answer are looked at. */
const MOST_SIZES = 200;
/** So far back a link may have begun: in entries of the log, and in letters. */
const MOST_ENTRIES = 512;
const MOST_LETTERS = 4096;

/** Of the session whose log the entries are from. */
type From = { events: Log; session: { cwd: string } };

/**
 * Entries of a log as a page gets them: the larger pictures by their names, and with the words of an answer how large the
 * pictures are that it shows from the disk. The same of a video that was sent or shown.
 */
export const withoutPictures = (events: SessionEvent[], from: From): SessionEvent[] =>
  events.map((event) => {
    if (event.type === "prompt") return { ...event, content: event.content.map(asTold) };
    if (event.type !== "update") return event;
    if (picturesInStep(event.update).length > 0) return { ...event, update: withoutStepPictures(event.update) };
    if (event.update.sessionUpdate !== "agent_message_chunk") return event;
    const sizes = sizesIn(event, from);
    const content = sizes ? withLinkedSizes(event.update.content, sizes) : asTold(event.update.content);
    return content === event.update.content ? event : { ...event, update: { ...event.update, content } };
  });

function asTold(block: ContentBlock): ContentBlock {
  if (block.type !== "resource_link") return withoutPicture(block);
  if (!block.uri.startsWith("file:") || !mediaType(block.uri)?.startsWith("video/")) return block;
  const path = pathOf(block.uri);
  const look = path === undefined || isElsewhere(path) ? undefined : videoOnDisk(path);
  return look ? withVideoLook(block, look) : block;
}

/** Undefined for an address that is none of a file here, such as one with a host. */
function pathOf(uri: string): string | undefined {
  try {
    return fileURLToPath(uri);
  } catch {
    return undefined;
  }
}

const partsIn = (update: SessionUpdate) =>
  update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update" ? (update.content ?? []) : [];

const picturesInStep = (update: SessionUpdate) => partsIn(update).flatMap((part) => stepPictureOf(part) ?? []);

const withoutStepPictures = (update: SessionUpdate) => {
  const content = partsIn(update).map((part) => {
    const picture = stepPictureOf(part);
    return picture ? { ...part, content: withoutPicture(picture) } : part;
  });
  return { ...update, content } as SessionUpdate;
};

function sizesIn(event: SessionEvent, { events: log, session }: From): LinkedSizes | undefined {
  const words = wordsOf(event);
  const text = words.includes(")") ? openLink(log, event) + words : words;
  if (!text.includes("](")) return undefined;
  const paths = new Set(linksIn(text).flatMap((address) => linkedPicture(address) ?? []));
  const sizes: LinkedSizes = {};
  for (const path of [...paths].slice(0, MOST_SIZES)) {
    // On Linux nothing here reads one, so it stays a link: a small file may hold a picture that hangs the page.
    if (process.platform === "linux" && /\.avif$/i.test(path)) continue;
    const at = resolve(session.cwd, path);
    if (!isElsewhere(at)) sizes[path] = sizeOnDisk(at);
  }
  return Object.keys(sizes).length > 0 ? sizes : undefined;
}

const wordsOf = (event: SessionEvent): string =>
  event.type === "update" &&
  event.update.sessionUpdate === "agent_message_chunk" &&
  event.update.content.type === "text"
    ? event.update.content.text
    : "";

/** The end of what is no whole link yet: `](`, some of the address, and then some of the title. */
const OPEN_LINK =
  /\](?:\((?:<[^<>\n]*|(?:<[^<>\n]*>|(?:[^\s()<>]|\([^\s()]*\))*)(?:\([^\s()]*|[ \t]+(?:"[^"\n]*"?|'[^'\n]*'?)?)?))?$/;

/**
 * An answer comes in pieces: the link that is still open in those before this one, as far as they have it. What a call
 * tells or a subagent says may be between them, as it does not end the text on the page.
 */
function openLink(log: Log, event: SessionEvent): string {
  const end = log.indexOf(event.seq);
  const by = speakerOf(event);
  // Each entry is read from the disk, and all of the node waits: not one before this text is.
  if (log.is(end, "opens")) return "";
  let before = "";
  for (let i = end - 1; i >= Math.max(0, end - MOST_ENTRIES); i--) {
    if (!log.is(i, "words")) continue;
    const piece = log.at(i);
    if (speakerOf(piece) !== by) continue;
    before = wordsOf(piece) + before;
    if (log.is(i, "opens") || before.includes("\n") || before.includes("](") || before.length > MOST_LETTERS) break;
  }
  return OPEN_LINK.exec(before.slice(-MOST_LETTERS))?.[0] ?? "";
}

const speakerOf = (event: SessionEvent) => (event.type === "update" ? parentOf(event.update) : undefined);

/** The picture with this name, in the log or in a prompt that waits. */
export function pictureIn(log: Log, waiting: SessionState["queue"], name: string): Image {
  const isIt = (block: ContentBlock): block is Image => block.type === "image" && pictureName(block.data) === name;
  const said = log.withPicture(name);
  const inLog =
    said?.type === "prompt"
      ? said.content
      : said?.type !== "update"
        ? []
        : said.update.sessionUpdate === "agent_message_chunk"
          ? [said.update.content]
          : picturesInStep(said.update);
  const picture = [...waiting.flatMap(({ content }) => content), ...inLog].find(isIt);
  if (!picture) throw new Error("This picture is not in the chat any more");
  return picture;
}

/** The next part of it, and how much there is of all of it. */
export async function partOf(
  { mimeType, data }: Image,
  { within, from }: Pick<Params<"session/picture">, "within" | "from">,
): Promise<PicturePart & { part: Buffer }> {
  const picture = Buffer.from(data, "base64");
  // A copy comes whole: who asks for more has got the beginning of the picture itself.
  const copy = within && from === 0 ? await copyOf(mimeType, picture, within) : undefined;
  if (copy) return { mimeType: copy.mimeType, part: copy.bytes, bytes: copy.bytes.length };
  return { mimeType, part: picture.subarray(from, from + PART), bytes: picture.length };
}
