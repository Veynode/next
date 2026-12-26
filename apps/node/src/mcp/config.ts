import type { AppEntry, FileApp, McpServerConfig } from "@veynode/protocol";
import { join } from "node:path";

import { isWindows } from "../programs";
import { leaveOut, readJson, replaceFile } from "../store/json-file";
import { secretsAmong, secretsIn } from "./plain-target";
import type { KeptSignIn } from "./sign-in";

export type KeptServer = McpServerConfig & {
  /** Tells it from another one that gets its name later. One from before there were ids has none. */
  id?: string | undefined;
  /** The person switched it off: no agent gets it, and it does not run. */
  switchedOff?: boolean | undefined;
  /** The agents on the person's other computers may use it too. */
  shared?: boolean | undefined;
  /** What it said last, so that nobody has to start it to know. */
  entries?: AppEntry[] | undefined;
  opens?: FileApp[] | undefined;
  /** Its own icon, as a data URL, or null when it has none. */
  logo?: string | null | undefined;
  signIn?: KeptSignIn | undefined;
};
type Configs = Record<string, KeptServer>;

/**
 * The MCP servers the person added, in `mcp-servers.json`. Their variables and headers are often secrets. What a sign-in
 * gave always is, and is in `mcp-sign-ins.json`: whoever looks at how the servers are set up, as agents do, has no need
 * of it.
 */
export class McpConfigStore {
  readonly #file: string;
  readonly #signInsFile: string;
  #configs: Configs = {};
  #secrets: string[] = [];

  constructor(home: string) {
    this.#file = join(home, "mcp-servers.json");
    const kept = Object.entries(readJson<Record<string, unknown>>(this.#file) ?? {});
    this.#signInsFile = join(home, "mcp-sign-ins.json");
    const signIns = readJson<Record<string, KeptSignIn>>(this.#signInsFile) ?? {};
    const usable = kept.map(([name, server]) => [name, usableOf(server)] as const);
    const configs: Configs = Object.fromEntries(
      usable.flatMap(([name, server]) => (server ? [[name, { signIn: signIns[name], ...server }]] : [])),
    );
    this.#take(configs);
    const { servers, signIns: all } = partsOf(configs);
    // Up to 0.2.4 they were with the rest.
    const isOld = usable.some(([, server]) => server?.signIn);
    if (isOld) replaceFile(this.#signInsFile, JSON.stringify(all));
    const others = usable.flatMap(([name, server]) => (server ? [] : [name]));
    if (others.length > 0) leaveOut(this.#file, others.join(", "), servers);
    else if (isOld) replaceFile(this.#file, JSON.stringify(servers));
  }

  /** What is not to be told anywhere, of all of them. */
  get secrets(): readonly string[] {
    return this.#secrets;
  }

  all(): Configs {
    return this.#configs;
  }

  /** Another thing about one of them. Nothing, when it is not there any more. */
  change(
    name: string,
    change: Pick<KeptServer, "switchedOff" | "shared" | "entries" | "opens" | "logo" | "signIn">,
  ): void {
    const known = this.#configs[name];
    if (known) this.set(name, { ...known, ...change });
  }

  set(name: string, config: KeptServer | null): void {
    const { [name]: _, ...others } = this.#configs;
    // One that is there already keeps its place in the list.
    const configs = config ? { ...this.#configs, [name]: config } : others;
    this.#save(configs);
    this.#take(configs);
  }

  #save(configs: Configs): void {
    const { servers, signIns } = partsOf(configs);
    // First, so that nothing is lost between the two.
    if (JSON.stringify(signIns) !== JSON.stringify(partsOf(this.#configs).signIns))
      replaceFile(this.#signInsFile, JSON.stringify(signIns));
    replaceFile(this.#file, JSON.stringify(servers));
  }

  #take(configs: Configs): void {
    this.#configs = configs;
    this.#secrets = Object.values(configs).flatMap(secretsOf);
  }
}

function partsOf(configs: Configs): { servers: Configs; signIns: Record<string, KeptSignIn> } {
  const all = Object.entries(configs);
  return {
    servers: Object.fromEntries(all.map(([name, server]) => [name, { ...server, signIn: undefined }])),
    signIns: Object.fromEntries(all.flatMap(([name, { signIn }]) => (signIn ? [[name, signIn]] : []))),
  };
}

function secretsOf(server: KeptServer): string[] {
  const { tokens, client } = server.signIn ?? {};
  const signIn = [tokens?.access_token, tokens?.refresh_token, tokens?.id_token, client?.client_secret];
  const own =
    "url" in server
      ? [...secretsIn(server.url), ...secretsAmong(server.headers)]
      : [...secretsIn(server.command), ...secretsAmong(server.env)];
  return [...signIn.filter((one) => one !== undefined), ...own];
}

/** What was kept of a server, or undefined when somebody wrote something else there by hand. */
function usableOf(kept: unknown): KeptServer | undefined {
  if (kept === null || typeof kept !== "object") return undefined;
  if ("url" in kept) {
    const { url, headers } = kept as { url: unknown; headers?: Record<string, string> | null };
    return typeof url === "string" ? { ...kept, url, headers: headers ?? {} } : undefined;
  }
  const { command, env } = kept as { command?: unknown; env?: Record<string, string> | null };
  return typeof command === "string" ? { ...kept, command, env: env ?? {} } : undefined;
}

/**
 * A command's words, as a shell would part them. Nothing else of a shell: no variables, no pipes. On Windows a `\` outside
 * of quotes is part of a path.
 */
export function wordsOf(command: string, windows = isWindows): string[] {
  const plain = /("(?:[^"\\]|\\.)*"|'[^']*')|\\/g;
  const said = windows ? command.replace(plain, (_, quoted?: string) => quoted ?? "\\\\") : command;
  const words = said.match(/(?:[^\s"'\\]|\\.|"(?:[^"\\]|\\.)*"|'[^']*')+/g) ?? [];
  return words.map((word) =>
    word.replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'|\\(.)/g, (_, double?: string, single?: string, escaped?: string) =>
      double !== undefined ? double.replace(/\\(["\\])/g, "$1") : (single ?? escaped ?? ""),
    ),
  );
}
