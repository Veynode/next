import { MOST_PAGE_FILE, type WebDownload } from "@veynode/protocol";
import { mkdirSync, rmSync } from "node:fs";
import { appendFile, mkdir, open, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Who watches a page hears so often how much of a file has come. */
const TELL_MS = 250;
/** So much of a file is told at once, before it is written as text. */
const PART_BYTES = 512 * 1024;
const ID = /^[\w-]{1,64}$/;

/** What a site or a phone calls a file, as a name that every system takes and that leads nowhere else. */
export function plainName(name: string): string {
  const last = name.split(/[/\\]/).at(-1) ?? "";
  // oxlint-disable-next-line no-control-regex
  const plain = last.replaceAll(/[\u0000-\u001f\u007f<>:"|?*]/g, "_").replace(/^[. ]+|[. ]+$/g, "");
  if (plain.length <= 120) return plain || "file";
  const end = /\.\w{1,12}$/.exec(plain)?.[0] ?? "";
  return plain.slice(0, 120 - end.length) + end;
}

type Coming = { of: object; told: WebDownload; path: string; toldAt: number; tell: (told: WebDownload) => void };

/**
 * The files of the pages that are watched from elsewhere: those the person gives a page, and those a page has them keep,
 * until they are on their device. Each belongs to its tab and goes with the tab's page.
 */
export class PageFiles {
  readonly #folder: string;
  readonly #folders = new Map<object, string>();
  readonly #given = new Map<string, { of: object; path: string; bytes: number }>();
  readonly #coming = new Map<string, Coming>();

  constructor(folder: string) {
    this.#folder = folder;
    // Of a node that broke down.
    rmSync(folder, { recursive: true, force: true });
  }

  /** Where a browser puts what it downloads, each under its id. */
  get downloads(): string {
    const folder = join(this.#folder, "downloads");
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    return folder;
  }

  /** Another part of a file that is for a page. */
  async take(of: object, { id, name, data }: { id: string; name: string; data: string }): Promise<void> {
    if (!ID.test(id)) throw new Error("This is no file");
    let file = this.#given.get(id);
    if (file && file.of !== of) throw new Error("This file is for another page");
    if (!file) {
      const folder = this.#folders.get(of) ?? join(this.#folder, crypto.randomUUID());
      this.#folders.set(of, folder);
      // The site sees its name, so each has a folder of its own.
      file = { of, path: join(folder, id, plainName(name)), bytes: 0 };
      this.#given.set(id, file);
      await mkdir(join(folder, id), { recursive: true, mode: 0o700 });
    }
    const bytes = Buffer.from(data, "base64");
    file.bytes += bytes.length;
    if (file.bytes > MOST_PAGE_FILE) throw new Error("This file is too large");
    await appendFile(file.path, bytes, { mode: 0o600 });
  }

  /** Where these files of a page are. */
  given(of: object, ids: string[]): string[] {
    return ids.map((id) => {
      const file = this.#given.get(id);
      if (file?.of !== of) throw new Error("This file is not there any more");
      return file.path;
    });
  }

  /** A page has the person keep a file. */
  begin(of: object, id: string, name: string, tell: Coming["tell"]): void {
    if (!ID.test(id)) return;
    const told: WebDownload = { id, name: plainName(name), received: 0, state: "coming" };
    this.#coming.set(id, { of, told, path: join(this.downloads, id), toldAt: Date.now(), tell });
    tell(told);
  }

  /** One that is made here, and not by the page. */
  async keep(of: object, name: string, file: Uint8Array, tell: Coming["tell"]): Promise<void> {
    const id = crypto.randomUUID();
    await writeFile(join(this.downloads, id), file, { mode: 0o600 });
    this.begin(of, id, name, tell);
    this.went(id, { received: file.length, bytes: file.length, state: "here" });
  }

  /** How it goes with it. False: nobody is to have it, or it is too large, and it had better end. */
  went(id: string, now: Pick<WebDownload, "received" | "bytes" | "state">): boolean {
    const one = this.#coming.get(id);
    if (!one) {
      if (ID.test(id) && now.state !== "coming") void rm(join(this.downloads, id), { force: true }).catch(() => {});
      return false;
    }
    const isLarge = Math.max(now.received, now.bytes ?? 0) > MOST_PAGE_FILE;
    if (isLarge) now = { ...now, state: "large" };
    const isNews = now.state !== one.told.state || Date.now() - one.toldAt >= TELL_MS;
    one.told = { ...one.told, ...now };
    if (isNews) {
      one.toldAt = Date.now();
      one.tell(one.told);
    }
    if (now.state === "failed" || isLarge) this.drop(one.of, id);
    return !isLarge;
  }

  /** For who watches the page now. */
  of(of: object): WebDownload[] {
    return [...this.#coming.values()].filter((one) => one.of === of).map(({ told }) => told);
  }

  async part(of: object, id: string, from: number): Promise<{ data: string; bytes: number }> {
    const one = this.#coming.get(id);
    if (one?.of !== of || one.told.state !== "here") throw new Error("This file is not there any more");
    const file = await open(one.path);
    try {
      const { size } = await stat(one.path);
      const { buffer, bytesRead } = await file.read(Buffer.alloc(PART_BYTES), 0, PART_BYTES, from);
      return { data: buffer.subarray(0, bytesRead).toString("base64"), bytes: size };
    } finally {
      await file.close();
    }
  }

  drop(of: object, id: string): void {
    const one = this.#coming.get(id);
    if (one?.of !== of) return;
    this.#coming.delete(id);
    void rm(one.path, { force: true }).catch(() => {});
  }

  /** The page of a tab has gone. */
  gone(of: object): void {
    for (const [id, one] of this.#coming) if (one.of === of) this.drop(of, id);
    for (const [id, one] of this.#given) if (one.of === of) this.#given.delete(id);
    const folder = this.#folders.get(of);
    this.#folders.delete(of);
    if (folder) void rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}
