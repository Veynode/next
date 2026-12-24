import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

import { answerOf, find, isWindows, ofWindows, withSearchPath } from "../programs";
import type { InstalledProgram } from "../store/added-agents";
import { answerFrom, bytesAt } from "../store/download";
import { moveFolder, removeFolder, tidyAway } from "../store/held";
import type { Download } from "./registry";

/** Some are 300 MB, and a line may be slow. */
const INSTALL_MS = 30 * 60_000;
const NPM = "https://registry.npmjs.org";

/** The registry that packages come from, without a `/` at its end. A mirror's may have a name and a password in it. */
export function npm(): string {
  const registry = (process.env.VEYNODE_REGISTRY || NPM).replace(/\/$/, "");
  if (URL.canParse(registry)) return registry;
  throw new Error("VEYNODE_REGISTRY has to be an address, such as https://npm.example.com");
}

/** Puts all of it at `folder`, or nothing. */
export async function whole<T>(folder: string, fill: (at: string) => Promise<T>): Promise<T> {
  const at = `${folder}.new-${crypto.randomUUID()}`;
  mkdirSync(at, { recursive: true });
  try {
    const made = await fill(at);
    await removeFolder(folder);
    await moveFolder(at, folder);
    return made;
  } finally {
    tidyAway(at);
  }
}

/**
 * A package of npm in one version, with what it depends on. This program is Bun, which does it; nothing the packages
 * bring runs meanwhile. By its own name (`argv0`) it would take itself for Node, which cannot.
 */
async function addPackage(at: string, name: string, version: string): Promise<void> {
  writeFileSync(join(at, "package.json"), '{ "private": true }');
  const command = [process.execPath, "add", "--ignore-scripts", "--exact", "--linker=hoisted", `${name}@${version}`];
  const env = {
    ...withSearchPath(process.env),
    BUN_BE_BUN: "1",
    // Without the `/` Bun leaves out the last part of its path.
    ...(npm() !== NPM && { npm_config_registry: `${npm()}/` }),
  };
  const said = await answerOf(command, env, INSTALL_MS, { cwd: at, argv0: "bun" });
  if (said?.code !== 0)
    throw new Error(`npm's ${name} could not be installed: ${said?.text.trim().slice(-500) ?? "it took too long"}`);
}

type Package = { bin?: string | Record<string, string>; engines?: { node?: string } };

/** What `npx` would start of it. */
function scriptOf({ bin }: Package, name: string): string | undefined {
  if (typeof bin === "string") return bin;
  // Several names may be for one script.
  const [script, ...others] = new Set(Object.values(bin ?? {}));
  return bin?.[name.replace(/^@.*\//, "")] ?? (others.length === 0 ? script : undefined);
}

function inside(folder: string, path: string): string {
  const file = resolve(folder, path);
  if (!file.startsWith(folder + sep)) throw new Error(`${path} is not in what was downloaded`);
  return file;
}

/** Gets an agent into a folder of its own, and says how it is started from there. */
export function install(folder: string, download: Download): Promise<InstalledProgram> {
  const { args, env } = download;
  return whole(folder, async (at): Promise<InstalledProgram> => {
    if (download.kind === "npm") {
      const { name, version } = download;
      await addPackage(at, name, version);
      const root = join("node_modules", name);
      const about = JSON.parse(readFileSync(join(at, root, "package.json"), "utf8")) as Package;
      const script = scriptOf(about, name);
      if (script === undefined) throw new Error(`npm's ${name} has no program`);
      inside(at, join(root, script));
      return { kind: "script", file: join(root, script), args, env, node: about.engines?.node };
    }
    const bytes = await bytesAt(new URL(download.url));
    if (new Bun.CryptoHasher("sha256").update(bytes).digest("hex") !== download.sha256)
      throw new Error("What was downloaded is not what the registry of agents says");
    const program = inside(at, download.program);
    if (isPacked(bytes)) await unpack(at, bytes);
    else {
      mkdirSync(dirname(program), { recursive: true });
      writeFileSync(program, bytes);
    }
    if (!existsSync(program)) throw new Error(`${download.program} is not in what was downloaded`);
    chmodSync(program, 0o755);
    return { kind: "program", file: download.program, args, env };
  });
}

const startsWith = (bytes: Uint8Array, text: string) =>
  Buffer.from(bytes.subarray(0, text.length)).equals(Buffer.from(text, "latin1"));
const isZip = (bytes: Uint8Array) => startsWith(bytes, "PK\x03\x04");
/** zip, gzip and bzip2. Some are the program itself. */
const isPacked = (bytes: Uint8Array) => isZip(bytes) || startsWith(bytes, "\x1f\x8b") || startsWith(bytes, "BZh");

async function unpack(at: string, bytes: Uint8Array): Promise<void> {
  const archive = join(at, ".archive");
  writeFileSync(archive, bytes);
  // The tar of a Mac and of Windows knows zip too, that of Linux does not.
  const command =
    isZip(bytes) && process.platform === "linux"
      ? ["unzip", "-q", archive, "-d", at]
      : [isWindows ? ofWindows("tar.exe") : "tar", "-xf", archive, "-C", at];
  const said = await answerOf(command, process.env, INSTALL_MS);
  rmSync(archive);
  if (said?.code !== 0)
    throw new Error(
      `What was downloaded could not be unpacked: ${said?.text.trim() ?? `there is no ${command[0]} here`}`,
    );
}

type Published = { dist?: { unpackedSize?: number }; optionalDependencies?: Record<string, string> };

const publishedAs = async (name: string, version: string, signal: AbortSignal) =>
  (await (await answerFrom(new URL(`${npm()}/${name}/${version}`), { signal })).json()) as Published;

/** How large it is on the disk without what it shares with others, or on the way for a single file. */
export async function sizeOf(download: Download): Promise<number | null> {
  const signal = AbortSignal.timeout(10_000);
  try {
    if (download.kind === "file") {
      const { ok, headers } = await answerFrom(new URL(download.url), { method: "HEAD", signal });
      return (ok && Number(headers.get("content-length"))) || null;
    }
    const { dist, optionalDependencies = {} } = await publishedAs(download.name, download.version, signal);
    // Of some the package only starts the program, which is in one for each kind of computer.
    const programs = Object.entries(optionalDependencies).filter(
      ([name, version]) =>
        name.startsWith(`${download.name}-`) &&
        name.endsWith(`${process.platform}-${process.arch}`) &&
        /^\d/.test(version),
    );
    const parts = await Promise.all(programs.map(([name, version]) => publishedAs(name, version, signal)));
    const sizes = [dist, ...parts.map((part) => part.dist)].map((one) => one?.unpackedSize);
    return sizes.reduce<number>((sum, size) => sum + (size ?? 0), 0) || null;
  } catch {
    return null;
  }
}

/**
 * What runs a script made for Node: the person's own Node when it is one the script works with, or else Bun as its makers
 * publish it. Not this program, though it is Bun: a script that starts itself again would start Veynode.
 */
export async function runtimeFor(folder: string, node: string | undefined): Promise<string> {
  const own = find("node");
  const version = own && /\d+\.\d+\.\d+/.exec((await answerOf([own, "--version"], process.env, 3000))?.text ?? "")?.[0];
  if (own && version && (node === undefined || Bun.semver.satisfies(version, node))) return own;
  return await bun(folder);
}

let coming: Promise<string> | undefined;

function bun(folder: string): Promise<string> {
  const name = `@oven/bun-${isWindows ? "windows" : process.platform}-${process.arch === "arm64" ? "aarch64" : process.arch}`;
  const at = join(folder, Bun.version);
  const file = join(at, "node_modules", name, isWindows ? "bin/bun.exe" : "bin/bun");
  if (existsSync(file)) return Promise.resolve(file);
  coming ??= whole(at, (part) => addPackage(part, name, Bun.version))
    .then(() => {
      chmodSync(file, 0o755);
      return file;
    })
    .finally(() => (coming = undefined));
  return coming;
}
