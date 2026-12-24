import type { WebEngines } from "@veynode/protocol";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { getCACertificates } from "node:tls";

import { moveFolder, removeFolder, tidyAway } from "../../store/held";
import { replaceFile } from "../../store/json-file";
import { hasDesktop } from "../displays";
import { unzip } from "./unzip";

/**
 * The Electron the window and the pages run on, as its makers publish it: with an update of Veynode a new one is got.
 * After a change of the version: SHASUMS256.txt of the release, and the sizes. `types` of `electron` in package.json too.
 */
const VERSION = "45.8.2";
const PUBLISHED: Partial<Record<string, { sha256: string; bytes: number }>> = {
  "darwin-arm64": { sha256: "4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e", bytes: 121_176_633 },
  "darwin-x64": { sha256: "5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f", bytes: 125_430_584 },
  "linux-arm64": { sha256: "95495383472fad0dd0ad369db46ec53b59ec74b47ce44efc3f67011b8b31eecc", bytes: 125_209_705 },
  "linux-x64": { sha256: "fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3", bytes: 124_257_934 },
  "win32-arm64": { sha256: "5d12016a128e277d8f765daccd6102ceae349f526b6f77879fb7b75fe8a55e94", bytes: 158_598_101 },
  "win32-x64": { sha256: "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3", bytes: 156_279_973 },
};
const GITHUB = "https://github.com/electron/electron/releases/download";
/** It comes to its end however slowly, but not when nothing has come for so long. */
const SILENT_MS = 30_000;
/** How often who waits hears how much is here. */
const TELL_MS = 250;

const IS_MAC = process.platform === "darwin";
const APP = "Veynode.app";
const PROGRAM = IS_MAC ? `${APP}/Contents/MacOS/Electron` : process.platform === "win32" ? "electron.exe" : "electron";
/** Beside the versions: what the app runs when the person starts it by itself (main/window/starter.ts). */
const OPENS = "opens.json";

type Published = { version: string; sha256: string; bytes: number };

/** The one for this computer. Undefined: there is none. */
export const published = (): Published | undefined => {
  const one = PUBLISHED[`${process.platform}-${process.arch}`];
  return one && { version: VERSION, ...one };
};

/**
 * Veynode's own browser: Electron, which is no part of Veynode's download, as it is larger than all the rest. The person
 * asks for it once, in the tab of a page, in Settings or with `vn desktop`.
 */
export class OwnBrowser {
  readonly #folder: string;
  readonly #wanted: Published | undefined;
  readonly #window: string;
  readonly #onChange: () => void;
  #coming: Promise<void> | undefined;
  #part: number | undefined;

  /** `folder`: has nothing else in it. `window`: with what it runs (main/window/). `onChange`: `told` says something else. */
  constructor(folder: string, window: string, onChange: () => void, wanted = published()) {
    this.#folder = folder;
    this.#onChange = onChange;
    this.#window = window;
    this.#wanted = wanted;
  }

  get told(): WebEngines["own"] {
    return {
      isInstalled: this.program !== undefined,
      ...(this.#part !== undefined && { coming: this.#part }),
      bytes: this.#wanted?.bytes ?? 0,
    };
  }

  /** What to start. Undefined: it is not here. After an update of Veynode that is the one before, until the new one is here. */
  get program(): string | undefined {
    const wanted = this.#wanted?.version;
    if (wanted === undefined || !existsSync(this.#folder)) return undefined;
    const others = readdirSync(this.#folder).filter((name) => /^[\d.]+$/.test(name));
    return [wanted, ...others.toSorted(Bun.semver.order).toReversed()]
      .map(this.#programOf)
      .find((one) => existsSync(one));
  }

  readonly #programOf = (version: string) => join(this.#folder, version, PROGRAM);

  get #isCurrent(): boolean {
    return this.#wanted !== undefined && this.program === this.#programOf(this.#wanted.version);
  }

  /**
   * What starts it, on this node's own program. `opens`: what is to run instead when the person starts it by itself, as
   * from the Dock. On a Linux computer without a desktop it draws in memory only, and by itself.
   */
  command(opens?: string[]): string[] | undefined {
    const { program } = this;
    if (program === undefined) return undefined;
    // The person has asked for it once. It is there with the next start, and what is not used any more goes then.
    if (this.#isCurrent) this.#tidy();
    else void this.install().catch((error: Error) => console.error(error.message));
    if (opens) replaceFile(join(this.#folder, OPENS), JSON.stringify(opens));
    const alone = ["--ozone-platform=headless", "--disable-gpu", "--force-device-scale-factor=2"];
    return [program, `--veynode=${this.#window}`, ...(hasDesktop() ? [] : alone)];
  }

  /** Whoever asks meanwhile waits for the same one. */
  install(): Promise<void> {
    if (this.#isCurrent) return Promise.resolve();
    this.#coming ??= this.#get().finally(() => {
      this.#coming = this.#part = undefined;
      this.#onChange();
    });
    return this.#coming;
  }

  async remove(): Promise<void> {
    if (this.#coming) throw new Error("It is just being installed");
    await removeFolder(this.#folder);
    this.#onChange();
  }

  async #get(): Promise<void> {
    const wanted = this.#wanted;
    if (!wanted) throw new Error("There is no browser for this kind of computer yet");
    this.#part = 0;
    this.#onChange();
    const name = `v${wanted.version}/electron-v${wanted.version}-${process.platform}-${process.arch}.zip`;
    // The same variable that Electron's own installer knows. A mirror's address ends with a slash there.
    const from = `${(process.env.ELECTRON_MIRROR || GITHUB).replace(/\/$/, "")}/${name}`;
    const zip = await this.#download(from, wanted).catch((error: Error) => {
      const why = `Veynode's browser could not be got from ${from} (ELECTRON_MIRROR can name a mirror): ${error.message}`;
      throw new Error(why, { cause: error });
    });
    // Beside its place until it is whole.
    const next = join(this.#folder, `${wanted.version}.new`);
    await removeFolder(next);
    await mkdir(next, { recursive: true, mode: 0o700 });
    await unzip(zip, next);
    if (IS_MAC) await this.#makeOurs(next);
    const app = join(next, IS_MAC ? `${APP}/Contents/Resources` : "resources", "app");
    for (const file of ["package.json", "main.js"])
      await Bun.write(join(app, file), Bun.file(join(this.#window, "starter", file)));
    const place = join(this.#folder, wanted.version);
    // What is there is not whole, or it would not be got again.
    await removeFolder(place);
    await moveFolder(next, place);
  }

  #tidy(): void {
    for (const other of readdirSync(this.#folder))
      if (other !== this.#wanted?.version && other !== OPENS) tidyAway(join(this.#folder, other));
  }

  /** The Dock and the menu bar call an app by what its bundle says. The programs in it stay as they were signed. */
  async #makeOurs(folder: string): Promise<void> {
    const app = join(folder, APP);
    await rename(join(folder, "Electron.app"), app);
    const icon = Bun.file(join(this.#window, "icon.icns"));
    if (await icon.exists()) await Bun.write(join(app, "Contents/Resources/electron.icns"), icon);
    const names = {
      CFBundleName: "Veynode",
      CFBundleDisplayName: "Veynode",
      CFBundleIdentifier: "com.veynode.desktop",
    };
    for (const [key, value] of Object.entries(names)) {
      const change = ["plutil", "-replace", key, "-string", value, join(app, "Contents/Info.plist")];
      if ((await Bun.spawn(change, { stdout: "ignore", stderr: "ignore" }).exited) !== 0)
        throw new Error("Veynode's browser could not be given its name");
    }
  }

  async #download(url: string, { sha256, bytes }: Published): Promise<Uint8Array> {
    const stuck = new AbortController();
    const watch = setTimeout(() => stuck.abort(new Error("nothing came any more")), SILENT_MS);
    try {
      // Also the certificates of the computer: a company that looks into all that comes in signs it with its own.
      const tls = { ca: [...getCACertificates("default"), ...getCACertificates("system")] };
      const response = await fetch(url, { signal: stuck.signal, tls });
      if (!response.ok) throw new Error(`the answer was ${response.status}`);
      const parts: Uint8Array[] = [];
      const hash = new Bun.CryptoHasher("sha256");
      let here = 0;
      let told = 0;
      for await (const part of response.body!) {
        parts.push(part);
        hash.update(part);
        here += part.length;
        watch.refresh();
        if (Date.now() - told < TELL_MS) continue;
        told = Date.now();
        this.#part = Math.min(1, here / bytes);
        this.#onChange();
      }
      if (hash.digest("hex") !== sha256) throw new Error("this is not what Electron published");
      this.#part = 1;
      this.#onChange();
      return Buffer.concat(parts);
    } finally {
      clearTimeout(watch);
    }
  }
}
