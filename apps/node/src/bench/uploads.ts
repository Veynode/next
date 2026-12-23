import { type FileHandle, mkdir, open, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";

type Upload = { file: FileHandle; path: string; name: string; size: number; got: number };

/** Where this computer's browsers put what they load. A Linux desktop may have it in the person's language. */
async function downloads(): Promise<string> {
  const usual = join(homedir(), "Downloads");
  if (!Bun.which("xdg-user-dir")) return usual;
  const said = (await Bun.$`xdg-user-dir DOWNLOAD`.nothrow().quiet().text()).trim();
  // Without a setting it says the home folder.
  return said && said !== homedir() ? said : usual;
}

/**
 * The files one page sends to this computer. Nothing here waits in place: macOS may ask the person for the folder, and
 * they answer that on the screen the same page shows.
 */
export class Uploads {
  readonly #folder: () => Promise<string>;
  readonly #open = new Map<string, Upload>();
  #left = false;

  constructor(folder = downloads) {
    this.#folder = folder;
  }

  async start(name: string, size: number): Promise<string> {
    const folder = await this.#folder();
    await mkdir(folder, { recursive: true });
    const id = crypto.randomUUID();
    const path = join(folder, `.${id}.part`);
    this.#open.set(id, { file: await open(path, "wx"), path, name: safeName(name), size, got: 0 });
    // The page has gone while the folder was asked for.
    if (this.#left) await this.cancel(id);
    return id;
  }

  /** The next one, as base64. */
  async part(id: string, data: string): Promise<void> {
    const upload = this.#get(id);
    const bytes = Buffer.from(data, "base64");
    if (upload.got + bytes.length > upload.size) throw new Error("This file is larger than it was when it was chosen");
    upload.got += bytes.length;
    await upload.file.appendFile(bytes);
  }

  /** The name it got, which is another one when there is such a file already, and the name of its folder. */
  async end(id: string): Promise<{ name: string; folder: string }> {
    const { file, path, name, size, got } = this.#get(id);
    if (got !== size) throw new Error("This file has not come in full");
    await file.close();
    const folder = dirname(path);
    const free = await reserve(folder, name);
    await rename(path, join(folder, free));
    this.#open.delete(id);
    return { name: free, folder: basename(folder) };
  }

  async cancel(id: string): Promise<void> {
    const upload = this.#open.get(id);
    this.#open.delete(id);
    if (!upload) return;
    await upload.file.close().catch(() => {});
    await rm(upload.path, { force: true });
  }

  /** The page has gone: what has not come in full goes too. */
  async leave(): Promise<void> {
    this.#left = true;
    await Promise.all([...this.#open.keys()].map((id) => this.cancel(id)));
  }

  #get(id: string): Upload {
    const upload = this.#open.get(id);
    if (!upload) throw new Error("This file is not sent any more");
    return upload;
  }
}

/** Only a name, whatever the page says: no folder, and nothing that a file system refuses. */
function safeName(name: string): string {
  const last = basename(name.replaceAll("\\", "/"));
  const plain = Array.from(last, (sign) => (sign < " " || sign === ":" ? "_" : sign)).join("");
  if (!plain || plain === "." || plain === "..") return "file";
  const end = extname(plain).slice(0, 20);
  // 255 bytes are the most, and a number may be added.
  let start = basename(plain, extname(plain));
  while (Buffer.byteLength(start) > 200) start = start.slice(0, -1);
  return start + end;
}

/** Makes an empty file of this name, or of "name 2", and so on: so two that come at once cannot take the same. */
async function reserve(folder: string, name: string): Promise<string> {
  const end = extname(name);
  for (let count = 1; ; count++) {
    const free = count === 1 ? name : `${basename(name, end)} ${count}${end}`;
    try {
      await (await open(join(folder, free), "wx")).close();
      return free;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}
