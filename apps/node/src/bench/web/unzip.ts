import { chmod, mkdir, symlink, writeFile } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";
import { promisify } from "node:util";
import { inflateRaw } from "node:zlib";

const inflate = promisify(inflateRaw);

/** The marks a zip has before its end, before each line of its list and before each file. */
const END = 0x06054b50;
const LINE = 0x02014b50;
const FILE = 0x04034b50;
/** What a file is, in the upper bits of its mode. */
const KIND = 0o170000;
const LINK = 0o120000;

/**
 * Puts what is in a zip into a folder, with the links and the rights to start programs that Unix keeps in it. Bun reads
 * no zips, and a computer need not have a program for them. None over 4 GB.
 */
export async function unzip(zip: Uint8Array, folder: string): Promise<void> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = zip.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end--;
  if (end < 0) throw new Error("This is not a zip");
  const text = new TextDecoder();
  let at = view.getUint32(end + 16, true);
  const links: [target: string, path: string][] = [];
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== LINE) throw new Error("This zip is broken");
    const packed = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const mode = view.getUint32(at + 38, true) >>> 16;
    const start = view.getUint32(at + 42, true);
    const name = text.decode(zip.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    const path = join(folder, name);
    if (normalize(name).startsWith("..") || view.getUint32(start, true) !== FILE) throw new Error("This zip is broken");
    // Some made on Windows have its own.
    if (/[\\/]$/.test(name)) {
      await mkdir(path, { recursive: true });
      continue;
    }
    // The file has a head of its own, with other lengths in it.
    const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    const bytes = zip.subarray(from, from + packed);
    const isPacked = view.getUint16(start + 8, true) !== 0;
    const content = isPacked ? await inflate(bytes) : bytes;
    await mkdir(dirname(path), { recursive: true });
    if ((mode & KIND) === LINK) links.push([text.decode(content), path]);
    else {
      await writeFile(path, content);
      if (mode & 0o111) await chmod(path, 0o755);
    }
  }
  // Last, so that nothing is written through one.
  for (const [target, path] of links) await symlink(target, path);
}
