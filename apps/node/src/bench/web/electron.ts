import type { WebEngines } from "@veynode/protocol";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { rename } from "node:fs/promises";
import { join } from "node:path";

import { fileFrom, withoutLogin } from "../../store/download";
import { removeFolder, tidyAway, whole } from "../../store/held";
import { replaceFile } from "../../store/json-file";
import { answerOf } from "../../programs";
import { hasDesktop } from "../displays";
import { giveIcon, OPENS, placeApp, placed, placedApp, placeEntry, removePlaced, takeName, tellApp } from "./app-place";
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
  "win32-arm64": { sha256: "5d12016a128e277d8f765daccd6102ceae349f526b6f77879fb7b75fe8a55e94", bytes: 156_279_973 },
  "win32-x64": { sha256: "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3", bytes: 158_598_101 },
};
const GITHUB = "https://github.com/electron/electron/releases/download";
/** The same files for where GitHub hardly gets through, as in China. The hash says that they are the same. */
const MIRROR = "https://registry.npmmirror.com/-/binary/electron";
/** How often who waits hears how much is here. */
const TELL_MS = 250;

const IS_MAC = process.platform === "darwin";
const APP = "Veynode.app";
const PROGRAM = IS_MAC ? `${APP}/Contents/MacOS/Electron` : process.platform === "win32" ? "electron.exe" : "electron";
/** Beside the versions, for the menu of Linux or Windows. */
const ICON = process.platform === "win32" ? "icon.ico" : "icon.png";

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
  readonly #icon: string;
  readonly #onChange: () => void;
  readonly #apps: string | undefined;
  #coming: Promise<void> | undefined;
  #part: number | undefined;

  /**
   * `folder`: has nothing else in it. `window`: with what it runs (main/window/). `onChange`: `told` says something else.
   * `apps`: where it is put among the person's apps, once they open the window. `icon`: of the app on a Mac.
   */
  constructor(
    folder: string,
    window: string,
    onChange: () => void,
    apps?: string,
    icon = join(window, "icon.icns"),
    wanted = published(),
  ) {
    this.#apps = apps;
    this.#folder = folder;
    this.#onChange = onChange;
    this.#window = window;
    this.#icon = icon;
    this.#wanted = wanted;
  }

  get told(): WebEngines["own"] {
    return {
      isInstalled: this.program !== undefined,
      ...(this.#part !== undefined && { coming: this.#part }),
      bytes: this.#wanted?.bytes ?? 0,
      ...(this.#apps && { isPlaced: placed(this.#apps) !== undefined }),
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

  /** The version of `program`. */
  get #version(): string | undefined {
    return this.program?.slice(this.#folder.length + 1).split(/[\\/]/)[0];
  }

  /** Puts it among the person's apps, who wants it there. `opens`: what it runs when they start it. */
  async place(opens: string[] | undefined): Promise<void> {
    const version = this.#version;
    if (!this.#apps || !opens || !version) throw new Error("This Veynode cannot be one of your apps");
    if (!IS_MAC) {
      const icon = join(this.#folder, ICON);
      await Bun.write(icon, Bun.file(join(this.#window, ICON)));
      await placeEntry(this.#apps, opens, icon);
    } else {
      if (!placedApp(this.#apps, version)) {
        const [from, starter] = [join(this.#folder, version, APP), join(this.#window, "starter")];
        await placeApp({ from, version, starter, apps: this.#apps });
      }
      const app = placed(this.#apps);
      if (app) tellApp(app, opens);
    }
    this.#onChange();
  }

  /** The new version and icon in the place of those there, before it starts. It starts all the same when that fails. */
  async placeAnew(opens: string[] | undefined): Promise<void> {
    if (IS_MAC) await this.#renewIcons().catch((error: Error) => console.error(`No new icon: ${error.message}`));
    if (!this.#apps || !opens || !placed(this.#apps)) return;
    await takeName(this.#apps).catch((error: Error) => console.error(`No new name: ${error.message}`));
    await this.place(opens).catch((error: Error) =>
      console.error(`Veynode could not be put into ${this.#apps}: ${error.message}`),
    );
  }

  async #renewIcons(): Promise<void> {
    const version = this.#version;
    const apps = [version && join(this.#folder, version, APP), this.#apps && placed(this.#apps)];
    for (const app of apps) if (app) await giveIcon(app, this.#icon);
  }

  async takeAway(): Promise<void> {
    if (this.#apps) await removePlaced(this.#apps);
    this.#onChange();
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
    const app = this.#apps && placedApp(this.#apps, this.#version ?? "");
    const itself = app ? join(app, PROGRAM.slice(APP.length + 1)) : program;
    const alone = ["--ozone-platform=headless", "--disable-gpu", "--force-device-scale-factor=2"];
    return [itself, `--veynode=${this.#window}`, ...(hasDesktop() ? [] : alone)];
  }

  get isInstalling(): boolean {
    return this.#coming !== undefined;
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
    if (this.#apps) await removePlaced(this.#apps);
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
    const named = process.env.ELECTRON_MIRROR;
    // GitHub once more at the end, however slow it is.
    const places = (named ? [named] : [GITHUB, MIRROR, GITHUB]).map(
      (place) => new URL(`${place.replace(/\/$/, "")}/${name}`),
    );
    mkdirSync(this.#folder, { recursive: true, mode: 0o700 });
    await whole(join(this.#folder, wanted.version), async (at) => {
      const zip = join(at, ".archive");
      await this.#download(places, zip, wanted).catch((error: Error) => {
        const why = `Veynode's browser could not be got from ${withoutLogin(places[0]!)} (ELECTRON_MIRROR can name a mirror): ${error.message}`;
        throw new Error(why, { cause: error });
      });
      await unzip(await Bun.file(zip).bytes(), at);
      await removeFolder(zip);
      if (IS_MAC) await this.#makeOurs(at);
      const app = join(at, IS_MAC ? `${APP}/Contents/Resources` : "resources", "app");
      for (const file of ["package.json", "main.js"])
        await Bun.write(join(app, file), Bun.file(join(this.#window, "starter", file)));
    });
  }

  async #download(places: URL[], zip: string, wanted: Published): Promise<void> {
    let told = 0;
    const onShare = (share: number) => {
      if (share < 1 && Date.now() - told < TELL_MS) return;
      told = Date.now();
      this.#part = share;
      this.#onChange();
    };
    await fileFrom(places, zip, wanted, onShare);
  }

  #tidy(): void {
    for (const other of readdirSync(this.#folder))
      if (other !== this.#wanted?.version && ![OPENS, ICON].includes(other)) tidyAway(join(this.#folder, other));
  }

  /** The Dock and the menu bar call an app by what its bundle says. The programs in it stay as they were signed. */
  async #makeOurs(folder: string): Promise<void> {
    const app = join(folder, APP);
    await rename(join(folder, "Electron.app"), app);
    await giveIcon(app, this.#icon);
    const names = {
      CFBundleName: "Veynode",
      CFBundleDisplayName: "Veynode",
      CFBundleIdentifier: "com.veynode.desktop",
    };
    for (const [key, value] of Object.entries(names)) {
      const change = ["plutil", "-replace", key, "-string", value, join(app, "Contents/Info.plist")];
      if ((await answerOf(change, process.env))?.code !== 0)
        throw new Error("Veynode's browser could not be given its name");
    }
  }
}
