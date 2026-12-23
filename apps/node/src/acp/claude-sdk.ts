import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { getCACertificates } from "node:tls";

import { replaceFile } from "../store/json-file";

/** What the build has beside the adapter: which SDK that needs, and what npm knows its content by. */
export type Published = { version: string; integrity: string };

const NPM = "https://registry.npmjs.org";
/** It comes to its end however slowly, but not when nothing has come for so long. */
const SILENT_MS = 30_000;

let coming: Promise<string> | undefined;

/**
 * The file of the Claude Agent SDK, which Claude's adapter runs on. It is Anthropic's, all rights reserved, so Veynode
 * does not pass it on: it gets what Anthropic has published, from npm, the first time somebody uses Claude Code here.
 * `folder` keeps one version. `VEYNODE_REGISTRY` is a mirror of npm, as for install.sh.
 */
export function claudeSdk(folder: string, wanted: Published): Promise<string> {
  const file = join(folder, wanted.version, "sdk.mjs");
  if (existsSync(file)) return Promise.resolve(file);
  coming ??= get(folder, wanted)
    .then(() => file)
    .finally(() => (coming = undefined));
  return coming;
}

async function get(folder: string, { version, integrity }: Published): Promise<void> {
  const registry = (process.env.VEYNODE_REGISTRY || NPM).replace(/\/$/, "");
  if (!URL.canParse(registry))
    throw new Error("VEYNODE_REGISTRY has to be an address, such as https://npm.example.com");
  const url = new URL(`${registry}/@anthropic-ai/claude-agent-sdk/-/claude-agent-sdk-${version}.tgz`);
  const login = [url.username, url.password].map(decodeURIComponent).join(":");
  // `fetch` leaves them out, and a chat shows the address when something goes wrong.
  url.username = url.password = "";
  try {
    const packed = await bytesAt(
      url,
      login === ":" ? {} : { authorization: `Basic ${Buffer.from(login).toString("base64")}` },
    );
    if (`sha512-${new Bun.CryptoHasher("sha512").update(packed).digest("base64")}` !== integrity)
      throw new Error("this is not what Anthropic published");
    const files = await new Bun.Archive(packed).files();
    // The file it is known by comes last.
    for (const name of ["LICENSE.md", "sdk.mjs"])
      replaceFile(join(folder, version, name), await files.get(`package/${name}`)!.text());
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    const from = `${url} (VEYNODE_REGISTRY can name a mirror)`;
    throw new Error(`Claude Code needs the Claude Agent SDK, which Veynode could not get from ${from}: ${why}`, {
      cause: error,
    });
  }
  for (const other of readdirSync(folder))
    if (other !== version) rmSync(join(folder, other), { recursive: true, force: true });
}

async function bytesAt(url: URL, headers: Record<string, string>): Promise<Uint8Array> {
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
