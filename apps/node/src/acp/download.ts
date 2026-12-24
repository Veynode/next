import { getCACertificates } from "node:tls";

/** It comes to its end however slowly, but not when nothing has come for so long. */
const SILENT_MS = 30_000;

/** What is at an address, whole. */
export async function bytesAt(url: URL, headers: Record<string, string> = {}): Promise<Uint8Array> {
  const stuck = new AbortController();
  const watch = setTimeout(() => stuck.abort(new Error("nothing came any more")), SILENT_MS);
  try {
    // Also the certificates of the computer: a company that looks into all that comes in signs it with its own.
    const tls = { ca: [...getCACertificates("default"), ...getCACertificates("system")] };
    const response = await fetch(url, { headers, signal: stuck.signal, tls });
    if (!response.ok) throw new Error(`the answer was ${response.status}`);
    const parts: Uint8Array[] = [];
    for await (const part of response.body!) {
      parts.push(part);
      watch.refresh();
    }
    return Buffer.concat(parts);
  } finally {
    clearTimeout(watch);
  }
}
