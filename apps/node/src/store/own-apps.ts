import type { OwnApp, OwnApps } from "@veynode/protocol";
import { join } from "node:path";

import { readJson, replaceFile } from "./json-file";

/** Which of Veynode's own Apps are installed, in `own-apps.json`. One that is not in it is. */
export class OwnAppStore {
  readonly #file: string;
  #apps: OwnApps;

  constructor(home: string) {
    this.#file = join(home, "own-apps.json");
    this.#apps = { git: true, ...readJson<Partial<OwnApps>>(this.#file) };
  }

  all(): OwnApps {
    return this.#apps;
  }

  has(app: OwnApp): boolean {
    return this.#apps[app];
  }

  set(app: OwnApp, installed: boolean): void {
    const apps = { ...this.#apps, [app]: installed };
    replaceFile(this.#file, JSON.stringify(apps));
    this.#apps = apps;
  }
}
