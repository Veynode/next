import type { ChosenIcon, FolderIcons } from "@veynode/protocol";
import { join } from "node:path";

import { readJson, replaceFile } from "./json-file";

/** The icons people gave their folders, in `folder-icons.json`. */
export class FolderIconStore {
  readonly #file: string;
  #icons: FolderIcons;

  constructor(home: string) {
    this.#file = join(home, "folder-icons.json");
    this.#icons = readJson<FolderIcons>(this.#file) ?? {};
  }

  all(): FolderIcons {
    return this.#icons;
  }

  set(path: string, icon: ChosenIcon | null): void {
    const { [path]: _, ...others } = this.#icons;
    const icons = icon ? { ...others, [path]: icon } : others;
    replaceFile(this.#file, JSON.stringify(icons));
    this.#icons = icons;
  }
}
