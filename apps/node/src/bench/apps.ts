import type { DesktopApp } from "@veynode/protocol";

type Found = DesktopApp & { path: string };

const LOOK_MS = 5_000;
/** One that was just installed is there the next time somebody looks. */
const SAME_MS = 10_000;
/** As sharp as the largest place an icon has in a page. */
const ICON_PIXELS = 64;

/** The apps the person has on this computer. `program`: scripts/build-mac-apps.ts makes it, for a Mac. */
export class InstalledApps {
  readonly #program: string | undefined;
  #found: Found[] = [];
  #looking: { at: number; done: Promise<void> } | undefined;

  constructor(program?: string) {
    this.#program = program;
  }

  /** Those there were when somebody looked last. The first time it looks itself, for the next one. */
  get known(): DesktopApp[] {
    if (!this.#looking) void this.list();
    return this.#found;
  }

  /** Those that are open first, each name once. */
  async list(): Promise<DesktopApp[]> {
    const now = Date.now();
    if (!this.#looking || now - this.#looking.at > SAME_MS) this.#looking = { at: now, done: this.#look() };
    await this.#looking.done;
    return this.#found.map(({ id, name, runs }) => ({ id, name, runs }));
  }

  /** As a PNG in base64. */
  async icon(id: string): Promise<string | null> {
    if (!this.#found.some((app) => app.id === id)) await this.list();
    const path = this.#found.find((app) => app.id === id)?.path;
    if (path === undefined) return null;
    const png = await this.#ask("icon", path, String(ICON_PIXELS));
    return png && png.length > 0 ? Buffer.from(png).toString("base64") : null;
  }

  async #look(): Promise<void> {
    const said = await this.#ask("list");
    if (!said) return;
    try {
      const names = new Set<string>();
      this.#found = (JSON.parse(new TextDecoder().decode(said)) as Found[]).filter(({ name }) => {
        const key = name.toLowerCase();
        return !names.has(key) && names.add(key);
      });
    } catch {
      // It did not get to its end. What was known stays.
    }
  }

  async #ask(...args: string[]): Promise<Uint8Array | undefined> {
    if (this.#program === undefined) return undefined;
    try {
      const child = Bun.spawn([this.#program, ...args], { stdin: "ignore", stderr: "ignore", timeout: LOOK_MS });
      return await new Response(child.stdout).bytes();
    } catch {
      return undefined;
    }
  }
}
