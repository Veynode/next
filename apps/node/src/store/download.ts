import { closeSync, openSync, writeSync } from "node:fs";
import { getCACertificates } from "node:tls";

/** It comes to its end however slowly, but not when nothing has come for so long. */
const SILENT_MS = 30_000;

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
async function* partsAt(url: URL): AsyncGenerator<{ part: Uint8Array; size: number | undefined }> {
  const stuck = new AbortController();
  const watch = setTimeout(() => stuck.abort(new Error("nothing came any more")), SILENT_MS);
  try {
    const response = await answerFrom(url, { signal: stuck.signal });
    if (!response.ok) throw new Error(`the answer was ${response.status}`);
    const size = Number(response.headers.get("content-length")) || undefined;
    for await (const part of response.body!) {
      yield { part, size };
      watch.refresh();
    }
  } finally {
    clearTimeout(watch);
  }
}

/** What is at an address, whole. */
export async function bytesAt(url: URL): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const { part } of partsAt(url)) parts.push(part);
  return Buffer.concat(parts);
}

/** Puts what is at an address into a file, as it comes. It answers with its hash. `known`: its size, if it is not said. */
export async function fileAt(
  url: URL,
  file: string,
  algorithm: "sha256" | "sha512",
  onShare: (share: number) => void = () => {},
  known?: number,
): Promise<Buffer> {
  const hasher = new Bun.CryptoHasher(algorithm);
  const output = openSync(file, "w");
  let length = 0;
  try {
    for await (const { part, size = known } of partsAt(url)) {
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
