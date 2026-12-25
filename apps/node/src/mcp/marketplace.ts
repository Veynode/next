import { getCACertificates } from "node:tls";

import type { DesktopSystem, StoreApp } from "@veynode/protocol";
import { z } from "zod";

import { pictureAt } from "./logo";

/** The repository `Veynode/marketplace`, where anybody can propose an App. */
const LIST = "https://veynode.com/marketplace/v1/apps.json";
const FRESH_MS = 10 * 60_000;
const PATIENCE_MS = 10_000;

/**
 * The list comes from the network, and what is in it runs on the person's computer. So it names a package or an address,
 * and never a command: no word of it means anything to npx or a shell but itself.
 */
const about = {
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().trim().min(1).max(40),
  by: z.string().min(1),
  what: z.string().min(1),
  website: z.url({ protocol: /^https$/ }),
  license: z.string().optional(),
  needs: z.string().optional(),
  /** Beside the list. */
  icon: z.string().optional(),
  picture: z.string().optional(),
};
const entry = z.union([
  z.strictObject({
    ...about,
    npm: z.string().regex(/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/),
    args: z.array(z.string().regex(/^[\w@./:=-]+$/)).default([]),
  }),
  z.strictObject({ ...about, url: z.url({ protocol: /^https$/ }) }),
]);
type Entry = z.infer<typeof entry> & Pick<StoreApp, "systems">;

const SYSTEMS: DesktopSystem[] = ["mac", "linux", "windows"];

/** One that is not as it should be is left out, and not all of them: a later list may have some that this one cannot read. */
export function entriesIn(list: unknown): Entry[] {
  const { apps, systems } = z
    .object({
      apps: z.array(z.unknown()),
      // By id, and not in the entries: 0.2.0-beta.18 leaves out an entry with a field it does not know.
      systems: z.record(z.string(), z.array(z.string())).catch({}),
    })
    .parse(list);
  const runs = new Map(Object.entries(systems));
  return apps.flatMap((one) => {
    const { data } = entry.safeParse(one);
    if (!data) return [];
    const on = runs.get(data.id);
    return on ? { ...data, systems: SYSTEMS.filter((system) => on.includes(system)) } : data;
  });
}

/** The MCP Apps of the Marketplace. */
export class Marketplace {
  readonly #address: URL;
  #read: { at: number; entries: Promise<Entry[]> } | undefined;
  /** By address. */
  readonly #pictures = new Map<string, Promise<string | null>>();

  /** Whoever makes an App tries it with a list of their own. */
  constructor(address = process.env.VEYNODE_MARKETPLACE ?? LIST) {
    this.#address = new URL(address);
  }

  /** In the order of the list. */
  async apps(): Promise<StoreApp[]> {
    const entries = await this.#entries();
    return await Promise.all(
      entries.map(async ({ icon, picture, ...app }) => ({
        ...app,
        icon: (await this.#picture(icon)) ?? undefined,
        hasPicture: picture !== undefined,
      })),
    );
  }

  async picture(id: string): Promise<string | null> {
    return await this.#picture((await this.#entries()).find((one) => one.id === id)?.picture);
  }

  /** What was read last is better than nothing while the list cannot be reached. */
  #entries(): Promise<Entry[]> {
    const before = this.#read;
    if (before && Date.now() - before.at < FRESH_MS) return before.entries;
    const read = {
      at: Date.now(),
      entries: this.#get().catch((error: Error) => {
        this.#read = before;
        if (before) return before.entries;
        throw new Error(`The list of Apps could not be read: ${error.message}`, { cause: error });
      }),
    };
    this.#read = read;
    return read.entries;
  }

  async #get(): Promise<Entry[]> {
    // Also the certificates of the computer, as in `download.ts` of the agents.
    const tls = { ca: [...getCACertificates("default"), ...getCACertificates("system")] };
    const answer = await fetch(this.#address, { signal: AbortSignal.timeout(PATIENCE_MS), redirect: "error", tls });
    if (!answer.ok) throw new Error(`the answer was ${answer.status}`);
    return entriesIn(await answer.json());
  }

  #picture(path: string | undefined): Promise<string | null> {
    if (path === undefined) return Promise.resolve(null);
    const { href, origin } = new URL(path, this.#address);
    // The list says what is shown, and not who is asked.
    if (origin !== this.#address.origin) return Promise.resolve(null);
    const known = this.#pictures.get(href);
    if (known) return known;
    const asked = pictureAt(href).catch(() => null);
    this.#pictures.set(href, asked);
    void asked.then((picture) => picture === null && this.#pictures.delete(href));
    return asked;
  }
}
