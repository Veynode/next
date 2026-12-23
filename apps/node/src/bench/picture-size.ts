import { type LinkedSizes, sizeIn } from "@veynode/protocol";
import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";

import { MOST_PICTURE } from "./file";
import { MOST_PIXELS } from "./picture-copy";

const PAGE = 4096;
/** A photo may have a small one of itself and more before it says how large it is, but no more than this. */
const MOST_READ = 1024 * 1024;

/**
 * How large the picture in a file is, or why there is none to show. Null if only reading all of it would tell. It is
 * asked for as an answer is on its way to a page, which waits for it: so hardly anything of the file is read, and at once.
 */
export function sizeOnDisk(path: string): LinkedSizes[string] {
  let file: number;
  try {
    // A pipe would be waited for.
    file = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return code === "ENOENT" || code === "ENOTDIR" ? { why: "missing" } : null;
  }
  try {
    const about = fstatSync(file);
    if (!about.isFile()) return { why: "format" };
    if (about.size > MOST_PICTURE) return { why: "size" };
    // It is only in the cloud so far, and reading would fetch it.
    if (about.blocks === 0 && about.size > 0) return null;
    const byte = bytesOf(file);
    const size = sizeIn(byte);
    if (size) return size.width * size.height > MOST_PIXELS ? { why: "size" } : size;
    return isPicture(byte) ? null : { why: "format" };
  } catch {
    return null;
  } finally {
    closeSync(file);
  }
}

/** The bytes of a file, read a page at a time. */
function bytesOf(file: number): (index: number) => number {
  const page = Buffer.alloc(PAGE);
  let start = -1;
  let length = 0;
  return (index) => {
    const from = index - (index % PAGE);
    if (from !== start) {
      if (from > MOST_READ) throw new Error("It is further on than anybody looks");
      length = readSync(file, page, 0, PAGE, from);
      start = from;
    }
    return index - from < length ? page[index - from]! : NaN;
  };
}

/** It begins as one. An AVIF, which has `ftyp` there, says its size in another way, and others may hide it well. */
const isPicture = (byte: (index: number) => number): boolean =>
  /^(\x89PNG|GIF8|RIFF|\xff\xd8|[^]{4}ftyp)/.test(
    String.fromCharCode(...Array.from({ length: 8 }, (_, i) => byte(i) || 0)),
  );
