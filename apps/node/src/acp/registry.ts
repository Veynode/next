import { z } from "zod";

import { answerFrom, bytesAt } from "../store/download";

const REGISTRY = "https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json";
/** It changes every hour at most. */
const FRESH_MS = 3600_000;
/** One that is slow is left out: the others are worth more than its mark. */
const ICON_MS = 5000;
const LARGEST_ICON = 64 * 1024;

/** Veynode knows these by itself, or they are only there for whoever has them from before. */
const LEFT_OUT = new Set(["claude-acp", "codex-acp", "opencode", "opencode-v2", "antigravity-acp", "kimi"]);

const run = { args: z.array(z.string()).default([]), env: z.record(z.string(), z.string()).default({}) };
const target = z.object({
  archive: z.url({ protocol: /^https$/ }),
  cmd: z.string().min(1),
  sha256: z.string().optional(),
  ...run,
});
/** Id and version are names of folders here. */
const entry = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1),
  version: z.string().regex(/^\d[\w.+-]*$/),
  authors: z.array(z.string()).default([]),
  license: z.string().optional(),
  website: z.url({ protocol: /^https?$/ }).optional(),
  repository: z.url({ protocol: /^https?$/ }).optional(),
  icon: z.url({ protocol: /^https$/ }).optional(),
  distribution: z.object({
    npx: z.object({ package: z.string(), ...run }).optional(),
    binary: z.record(z.string(), target).optional(),
  }),
});
type Entry = z.infer<typeof entry>;
type Run = { args: string[]; env: Record<string, string> };

/** What there is of an agent for one kind of computer. */
export type Download = Run &
  ({ kind: "npm"; name: string; version: string } | { kind: "file"; url: string; sha256: string; program: string });

export type Listed = Omit<Entry, "distribution" | "icon"> & {
  icon?: string | undefined;
  download?: Download | undefined;
};

/** A package in one version, and nothing else npm would take: a range could be something else tomorrow. */
const PACKAGE = /^((?:@[\w.-]+\/)?[\w.-]+)@(\d+\.\d+\.\d+[\w.+-]*)$/;
const SHA256 = /^[0-9a-f]{64}$/i;
const SYSTEMS: Partial<Record<string, string>> = {
  "darwin-arm64": "darwin-aarch64",
  "darwin-x64": "darwin-x86_64",
  "linux-arm64": "linux-aarch64",
  "linux-x64": "linux-x86_64",
  "win32-arm64": "windows-aarch64",
  "win32-x64": "windows-x86_64",
};

/** npm knows its files by their content. Of any other file the registry has to say it, or anything could be in its place. */
function downloadOf({ npx, binary }: Entry["distribution"], system: string): Download | undefined {
  const [, name, version] = PACKAGE.exec(npx?.package ?? "") ?? [];
  if (npx && name && version) return { kind: "npm", name, version, args: npx.args, env: npx.env };
  const file = binary?.[SYSTEMS[system] ?? ""];
  if (!file?.sha256 || !SHA256.test(file.sha256)) return undefined;
  const { archive: url, cmd: program, sha256, args, env } = file;
  return { kind: "file", url, sha256: sha256.toLowerCase(), program, args, env };
}

/** The agents in the text of a registry. One that is not as it should be is left out, and not all of them. */
export function listedIn(text: string, system: string): Listed[] {
  const { agents } = z.object({ agents: z.array(z.unknown()) }).parse(JSON.parse(text));
  return agents.flatMap((one) => {
    const { data } = entry.safeParse(one);
    if (!data || LEFT_OUT.has(data.id)) return [];
    const { distribution, ...about } = data;
    return [{ ...about, download: downloadOf(distribution, system) }];
  });
}

/** The public registry of ACP: https://github.com/agentclientprotocol/registry (Apache-2.0). */
export class AgentRegistry {
  readonly #address: string;
  readonly #icons = new Map<string, Promise<string | undefined>>();
  #read: { at: number; agents: Promise<Listed[]> } | undefined;

  constructor(address = REGISTRY) {
    this.#address = address;
  }

  /** In the order of their names. */
  all(): Promise<Listed[]> {
    if (this.#read && Date.now() - this.#read.at < FRESH_MS) return this.#read.agents;
    const read = { at: Date.now(), agents: this.#get() };
    this.#read = read;
    read.agents.catch(() => {
      if (this.#read === read) this.#read = undefined;
    });
    return read.agents;
  }

  async get(id: string): Promise<Listed> {
    const found = (await this.all()).find((one) => one.id === id);
    if (!found) throw new Error("This agent is not in the registry any more");
    return found;
  }

  async #get(): Promise<Listed[]> {
    const text = await bytesAt(new URL(this.#address)).catch((error: Error) => {
      throw new Error(`The list of agents could not be read: ${error.message}`, { cause: error });
    });
    const agents = listedIn(new TextDecoder().decode(text), `${process.platform}-${process.arch}`);
    const named = agents.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
    return await Promise.all(named.map(async (one) => ({ ...one, icon: await this.#icon(one.icon) })));
  }

  #icon(url: string | undefined): Promise<string | undefined> {
    if (url === undefined) return Promise.resolve(undefined);
    const known = this.#icons.get(url) ?? iconAt(url);
    this.#icons.set(url, known);
    return known;
  }
}

async function iconAt(url: string): Promise<string | undefined> {
  try {
    const response = await answerFrom(new URL(url), { signal: AbortSignal.timeout(ICON_MS) });
    const picture = await response.arrayBuffer();
    if (!response.ok || picture.byteLength > LARGEST_ICON) return undefined;
    return `data:image/svg+xml;base64,${Buffer.from(picture).toString("base64")}`;
  } catch {
    return undefined;
  }
}
