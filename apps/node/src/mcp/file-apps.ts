/**
 * Apps that open a file, as Google Antigravity has it (https://antigravity.google/docs/mcp-apps.md, "Custom file viewers
 * and editors"), so that what is written for it works here. A tool says which files its page can show. It is called with
 * the name of one and an address that only this App knows; what is behind that it reads from its host, never the path.
 * The MCP Apps spec has a draft of its own, with another call: it would go beside this.
 */
import type { Tool } from "@modelcontextprotocol/client";
import { type AppResult, MOST_APP_FILE } from "@veynode/protocol";
import { realpath, stat } from "node:fs/promises";
import { basename } from "node:path";

const UI = "com.google.antigravity/ui";

/** What Veynode says it can do of it. Without saying where a file is written, all are only read. */
export const FILE_APPS = { [UI]: { entrypoints: ["file"] } };

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** The files a tool says it opens. */
export function filesOf({ _meta }: Tool): { title: string | undefined; extensions: string[] }[] {
  const { entrypoints } = record(_meta?.[UI]);
  if (!Array.isArray(entrypoints)) return [];
  return entrypoints.map(record).flatMap(({ type, title, extensions }) => {
    if (type !== "file" || !Array.isArray(extensions)) return [];
    const names = extensions
      .filter((one) => typeof one === "string")
      .map((one) => one.trim().toLowerCase().replace(/^\.*/, "."))
      .filter((one) => one !== ".");
    const said = typeof title === "string" ? title.trim() : "";
    return names.length > 0 ? [{ title: said || undefined, extensions: [...new Set(names)] }] : [];
  });
}

/** What its tool is called with. */
export function inputFor(path: string): { file: { name: string; resourceUri: string } } {
  const name = basename(path);
  // Another scheme would not do: some take a `file:` for a path.
  return { file: { name, resourceUri: `antigravity-file://${crypto.randomUUID()}/${encodeURIComponent(name)}` } };
}

/** Whether this is the address that the App got with that call. */
export const isFileOf = (input: Record<string, unknown>, uri: string): boolean =>
  record(input.file).resourceUri === uri;

/** `path`: without links. One that was put there since could lead anywhere. */
export async function mustOpen(path: string): Promise<void> {
  const isIt = (await realpath(path).catch(() => undefined)) === path;
  const about = isIt ? await stat(path).catch(() => undefined) : undefined;
  if (!about) throw new Error("This file is not there any more");
  if (!about.isFile()) throw new Error("This is not a file");
  // Some look for these words, to say it in their own.
  if (about.size > MOST_APP_FILE) throw new Error("This file is too large: it exceeds the limit of 10 MiB");
}

/** The file as it is now, as the answer to `resources/read`. */
export async function readFor(path: string, uri: string): Promise<AppResult> {
  await mustOpen(path);
  const blob = Buffer.from(await Bun.file(path).bytes()).toString("base64");
  return { contents: [{ uri, mimeType: "application/octet-stream", blob }] };
}
