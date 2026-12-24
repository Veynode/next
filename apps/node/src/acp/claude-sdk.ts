import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { bytesAt, withoutLogin } from "../store/download";
import { tidyAway } from "../store/held";
import { replaceFile } from "../store/json-file";
import { npm } from "./install";

/** What the build has beside the adapter: which SDK that needs, and what npm knows its content by. */
export type Published = { version: string; integrity: string };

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
  const url = new URL(`${npm()}/@anthropic-ai/claude-agent-sdk/-/claude-agent-sdk-${version}.tgz`);
  try {
    const packed = await bytesAt(url);
    if (`sha512-${new Bun.CryptoHasher("sha512").update(packed).digest("base64")}` !== integrity)
      throw new Error("this is not what Anthropic published");
    const files = await new Bun.Archive(packed).files();
    // The file it is known by comes last.
    for (const name of ["LICENSE.md", "sdk.mjs"])
      replaceFile(join(folder, version, name), await files.get(`package/${name}`)!.text());
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    const from = `${withoutLogin(url)} (VEYNODE_REGISTRY can name a mirror)`;
    throw new Error(`Claude Code needs the Claude Agent SDK, which Veynode could not get from ${from}: ${why}`, {
      cause: error,
    });
  }
  for (const other of readdirSync(folder)) if (other !== version) tidyAway(join(folder, other));
}
