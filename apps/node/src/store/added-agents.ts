import { join } from "node:path";

import { readJson, replaceFile } from "./json-file";

/** How an agent out of the Marketplace is started. All paths are in the folder of its version. */
export type InstalledProgram = {
  /** A script for Node, or a program. */
  kind: "script" | "program";
  file: string;
  args: string[];
  env: Record<string, string>;
  /** The versions of Node the script works with, as its package has it. */
  node?: string | undefined;
};

export type AddedAgent = {
  name: string;
  /** Its mark, as a data URL. */
  icon?: string | undefined;
  /** Out of the Marketplace, or the person's own command. */
  program: ({ version: string } & InstalledProgram) | { command: string; env: Record<string, string> };
  /** Nobody was signed in when it was asked last. */
  signedOut?: boolean | undefined;
  /** Variables the person signed in to it with. They stay when it is updated. */
  keys?: Record<string, string> | undefined;
  /** What the person chose last in one of its chats. */
  model?: string | undefined;
  /** It was removed. Its chats still say what it was called. */
  gone?: boolean | undefined;
};

/** The agents the person installed or added, by id, in `agents.json`. Their variables may be secrets. */
export class AddedAgentStore {
  readonly #file: string;
  #agents: Record<string, AddedAgent>;

  constructor(home: string) {
    this.#file = join(home, "agents.json");
    this.#agents = readJson<Record<string, AddedAgent>>(this.#file) ?? {};
  }

  all(): Record<string, AddedAgent> {
    return this.#agents;
  }

  set(id: string, agent: AddedAgent): void {
    const agents = { ...this.#agents, [id]: agent };
    replaceFile(this.#file, JSON.stringify(agents));
    this.#agents = agents;
  }
}
