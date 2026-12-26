import type { VideoLook } from "@veynode/protocol";
import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";

/** So many of its parts are looked at. A file made for it has millions. */
const MOST_BOXES = 2000;

/** Bytes of the file. Throws where there are none. */
type Read = (from: number, length: number) => Buffer;
/** A part of a file: what it is called, and where what is in it begins and ends. */
type Box = { type: string; from: number; to: number };

/**
 * How large the pictures of a video on the disk are and how long it is, for MP4, MOV, WebM. Undefined for others, one that
 * is broken and one without pictures. As with a picture (`sizeOnDisk`), a page waits for it, so hardly anything is read.
 */
export function videoOnDisk(path: string): VideoLook | undefined {
  let file: number;
  try {
    // A pipe would be waited for.
    file = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  } catch {
    return undefined;
  }
  try {
    const about = fstatSync(file);
    // One without blocks is only in the cloud so far, and reading would fetch it.
    if (!about.isFile() || about.blocks === 0) return undefined;
    const read: Read = (from, length) => {
      const bytes = Buffer.alloc(length);
      if (readSync(file, bytes, 0, length, from) < length) throw new Error("It ends before that");
      return bytes;
    };
    const look = read(0, 4).readUInt32BE() === EBML ? lookOfWebm(read, about.size) : lookOfMp4(read, about.size);
    if (!look) return undefined;
    const { seconds, ...size } = look;
    if (!(size.width > 0 && size.height > 0)) return undefined;
    return { ...size, ...(seconds !== undefined && seconds > 0 && Number.isFinite(seconds) && { seconds }) };
  } catch {
    return undefined;
  } finally {
    closeSync(file);
  }
}

function lookOfMp4(read: Read, size: number): VideoLook | undefined {
  let left = MOST_BOXES;
  function* boxes(from: number, to: number): Generator<Box> {
    for (let at = from; at + 8 <= to && left-- > 0;) {
      const head = read(at, 8);
      const short = head.readUInt32BE(0);
      // 0: to the end. 1: the length needs more room, and stands behind the name.
      const length = short === 0 ? to - at : short === 1 ? Number(read(at + 8, 8).readBigUInt64BE()) : short;
      const start = at + (short === 1 ? 16 : 8);
      if (at + length < start) return;
      yield { type: head.toString("latin1", 4), from: start, to: Math.min(to, at + length) };
      at += length;
    }
  }
  const inside = ({ from, to }: Box, type: string) => {
    for (const box of boxes(from, to)) if (box.type === type) return box;
    return undefined;
  };

  const movie = inside({ type: "", from: 0, to: size }, "moov");
  if (!movie) return undefined;
  let seconds: number | undefined;
  let found: VideoLook | undefined;
  for (const box of boxes(movie.from, movie.to)) {
    if (box.type === "mvhd") {
      const isLong = read(box.from, 1)[0] === 1;
      const times = read(box.from + (isLong ? 20 : 12), 12);
      seconds = (isLong ? Number(times.readBigUInt64BE(4)) : times.readUInt32BE(4)) / times.readUInt32BE(0);
    }
    if (box.type !== "trak" || found) continue;
    const head = inside(box, "tkhd");
    if (!head) continue;
    // The matrix, and behind it the size.
    const about = read(head.from + (read(head.from, 1)[0] === 1 ? 52 : 40), 44);
    const [width, height] = [about.readUInt32BE(36) / 65_536, about.readUInt32BE(40) / 65_536].map(Math.round);
    // A track of sound has none.
    if (!width || !height) continue;
    // A phone that was held upright: the pictures lie on their side in the file.
    const isTurned = about.readInt32BE(0) === 0 && about.readInt32BE(4) !== 0;
    found = isTurned ? { width: height, height: width } : { width, height };
  }
  return found && { ...found, ...(seconds !== undefined && { seconds }) };
}

const EBML = 0x1a45dfa3;
const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const TIMES = 0x2ad7b1;
const DURATION = 0x4489;
const TRACKS = 0x1654ae6b;
const TRACK = 0xae;
const VIDEO = 0xe0;
const WIDTH = 0xb0;
const HEIGHT = 0xba;
const CLUSTER = 0x1f43b675;
const INTO = new Set([SEGMENT, INFO, TRACKS, TRACK, VIDEO]);

function lookOfWebm(read: Read, size: number): VideoLook | undefined {
  let width = 0;
  let height = 0;
  /** Nanoseconds in each of the parts that times are counted in. */
  let unit = 1_000_000;
  let duration: number | undefined;
  const whole = (from: number, length: number) => (length > 0 ? read(from, length).readUIntBE(0, length) : 0);
  for (let at = 0, left = MOST_BOXES; at + 2 <= size && left > 0; left--) {
    // The first bit that is set says how many bytes a number has. It belongs to a name, and not to a length.
    const first = read(at, 1)[0]!;
    const named = Math.clz32(first) - 23;
    if (named > 4) break;
    const id = whole(at, named);
    const second = read(at + named, 1)[0]!;
    const long = Math.clz32(second) - 23;
    if (long > 8) break;
    let length = second & (0xff >> long);
    for (const byte of long > 1 ? read(at + named + 1, long - 1) : []) length = length * 256 + byte;
    const from = at + named + long;
    // Here the pictures begin. What is asked for stands before them.
    if (id === CLUSTER) break;
    if (id === WIDTH && !width) width = whole(from, length);
    if (id === HEIGHT && !height) height = whole(from, length);
    if (id === TIMES) unit = whole(from, length);
    if (id === DURATION) duration = length === 4 ? read(from, 4).readFloatBE() : read(from, 8).readDoubleBE();
    at = INTO.has(id) ? from : from + length;
  }
  if (!width || !height) return undefined;
  return { width, height, ...(duration !== undefined && { seconds: (duration * unit) / 1e9 }) };
}
