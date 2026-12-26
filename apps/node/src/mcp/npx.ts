import { join } from "node:path";
import type { McpServerConfig, ServerVersion } from "@veynode/protocol";
import { z } from "zod";

import { answerOf, find } from "../programs";
import { readJson } from "../store/json-file";
import { wordsOf } from "./config";

const PACKAGE = /^((?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*)(?:@([\w.^~+-]+))?$/i;

type Package = { name: string; spec: string; isLatest: boolean };

/** The package of npm that a command has `npx` start. */
export function packageOf(command: string): Package | undefined {
  const [program = "", ...words] = wordsOf(command);
  if (!/(^|[\\/])npx(\.cmd)?$/i.test(program)) return undefined;
  const spec = words.find((word) => word !== "-y" && word !== "--yes");
  const [, name, version] = PACKAGE.exec(spec ?? "") ?? [];
  return spec && name ? { name, spec, isLatest: version === "latest" } : undefined;
}

/** Without this `npx` takes the newest version from its cache, where it can be some minutes old. */
export const ASK_NPM = { npm_config_prefer_online: "true" };

type Env = Record<string, string>;

async function npm(env: Env, ...words: string[]): Promise<string | undefined> {
  const program = find("npm");
  const answer = program ? await answerOf([program, ...words], env) : undefined;
  return answer?.code === 0 ? answer.out.trim() : undefined;
}

/**
 * Which version of a server is there, and which one npm has. Not what the server says of itself: some never raise that.
 * `npx` keeps each package in a folder named after what it was asked for.
 */
export async function versionOf(config: McpServerConfig, environment: Env): Promise<ServerVersion> {
  const wanted = "command" in config ? packageOf(config.command) : undefined;
  if (!wanted || !("command" in config)) return {};
  const env = { ...environment, ...config.env };
  const [cache, newest] = await Promise.all([
    npm(env, "config", "get", "cache"),
    // Any other version stays as it is, however often it starts.
    wanted.isLatest ? npm({ ...env, ...ASK_NPM }, "view", wanted.spec, "version") : undefined,
  ]);
  const folder = new Bun.CryptoHasher("sha512").update(wanted.spec).digest("hex").slice(0, 16);
  const about = cache && readJson(join(cache, "_npx", folder, "node_modules", wanted.name, "package.json"));
  const installed = z.object({ version: z.string() }).safeParse(about).data?.version;
  return { installed, newest: newest || undefined };
}
