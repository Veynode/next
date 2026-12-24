import type { AppEntry, McpServerConfig } from "@veynode/protocol";
import { join } from "node:path";

import { isWindows } from "../programs";
import { readJson, replaceFile } from "../store/json-file";
import type { KeptSignIn } from "./sign-in";

export type KeptServer = McpServerConfig & {
  /** The person switched it off: no agent gets it, and it does not run. */
  switchedOff?: boolean | undefined;
  /** What it said last, so that nobody has to start it to know. */
  entries?: AppEntry[] | undefined;
  /** Its own icon, as a data URL, or null when it has none. */
  logo?: string | null | undefined;
  signIn?: KeptSignIn | undefined;
};
type Configs = Record<string, KeptServer>;

/**
 * The MCP servers the person added, in `mcp-servers.json`. Their variables and headers are often secrets, and what a
 * sign-in gave always is.
 */
export class McpConfigStore {
  readonly #file: string;
  #configs: Configs;

  constructor(home: string) {
    this.#file = join(home, "mcp-servers.json");
    this.#configs = readJson<Configs>(this.#file) ?? {};
  }

  all(): Configs {
    return this.#configs;
  }

  /** Another thing about one of them. Nothing, when it is not there any more. */
  change(name: string, change: Pick<KeptServer, "switchedOff" | "entries" | "logo" | "signIn">): void {
    const known = this.#configs[name];
    if (known) this.set(name, { ...known, ...change });
  }

  set(name: string, config: KeptServer | null): void {
    const { [name]: _, ...others } = this.#configs;
    // One that is there already keeps its place in the list.
    const configs = config ? { ...this.#configs, [name]: config } : others;
    replaceFile(this.#file, JSON.stringify(configs));
    this.#configs = configs;
  }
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
