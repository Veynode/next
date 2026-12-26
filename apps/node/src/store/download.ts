import { closeSync, openSync, writeSync } from "node:fs";
import { getCACertificates } from "node:tls";

/** It comes to its end however slowly, but not when nothing has come for so long. */
const SILENT_MS = 30_000;
/** With another place to get it from, this much has to be here after that time: in some countries GitHub only trickles. */
const START = { ms: 10_000, bytes: 3_000_000 };

/** An address without the name and the password in it, to be shown. */
export function withoutLogin(address: URL): URL {
  const url = new URL(address);
  url.username = url.password = "";
  return url;
}

/** Asks for what is at an address. It may have a name and a password in it, as that of a mirror. */
export function answerFrom(url: URL, how: { method?: string; signal: AbortSignal }): Promise<Response> {
  // Also the certificates of the computer: a company that looks into all that comes in signs it with its own.
  const tls = { ca: [...getCACertificates("default"), ...getCACertificates("system")] };
  // `fetch` leaves them out without a word.
  const login = [url.username, url.password].map(decodeURIComponent).join(":");
  const headers = login === ":" ? {} : { authorization: `Basic ${Buffer.from(login).toString("base64")}` };
  return fetch(withoutLogin(url), { ...how, headers, tls });
}

/** What is at an address, part after part as it comes. `size`: of all of it, where that is known. */
async function* partsAt(
  url: URL,
  start?: typeof START,
): AsyncGenerator<{ part: Uint8Array; size: number | undefined }> {
  const stuck = new AbortController();
  let length = 0;
  const first =
    start && setTimeout(() => length < start.bytes && stuck.abort(new Error("it came too slowly")), start.ms);
  const watch = setTimeout(() => stuck.abort(new Error("nothing came any more")), SILENT_MS);
  try {
    const response = await answerFrom(url, { signal: stuck.signal });
    if (!response.ok) throw new Error(`the answer was ${response.status}`);
    const size = Number(response.headers.get("content-length")) || undefined;
    for await (const part of response.body!) {
      length += part.length;
      yield { part, size };
      watch.refresh();
    }
  } finally {
    clearTimeout(watch);
    clearTimeout(first);
  }
}

/** What is at an address, whole. */
export async function bytesAt(url: URL): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const { part } of partsAt(url)) parts.push(part);
  return Buffer.concat(parts);
}

/**
 * Puts what is at an address into a file, as it comes. It answers with its hash. `known`: its size, if it is not said.
 * `start`: it fails when less than that has come by then.
 */
export async function fileAt(
  url: URL,
  file: string,
  algorithm: "sha256" | "sha512",
  onShare: (share: number) => void = () => {},
  known?: number,
  start?: typeof START,
): Promise<Buffer> {
  const hasher = new Bun.CryptoHasher(algorithm);
  const output = openSync(file, "w");
  let length = 0;
  try {
    for await (const { part, size = known } of partsAt(url, start)) {
      hasher.update(part);
      // All of it: a disk may take less than it was given.
      for (let at = 0; at < part.length;) at += writeSync(output, part, at);
      length += part.length;
      if (size !== undefined) onShare(Math.min(1, length / size));
    }
  } finally {
    closeSync(output);
  }
  return hasher.digest();
}

/** The same from the first of these places that has the right file, and is not too slow while there is another. */
export async function fileFrom(
  urls: URL[],
  file: string,
  { sha256, bytes }: { sha256: string; bytes: number },
  onShare?: (share: number) => void,
  start = START,
): Promise<void> {
  const [url, ...others] = urls;
  if (!url) throw new Error("there is no place to get it from");
  try {
    const hash = await fileAt(url, file, "sha256", onShare, bytes, others.length > 0 ? start : undefined);
    if (hash.toString("hex") !== sha256) throw new Error("this is not what was published");
  } catch (error) {
    if (others.length === 0) throw error;
    console.warn(`${withoutLogin(url).host}: ${(error as Error).message}. Trying ${others[0]!.host}`);
    await fileFrom(others, file, { sha256, bytes }, onShare, start);
  }
}
