import { chmodSync, existsSync, linkSync, mkdirSync, openSync, closeSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { version as own } from "../../package.json";
import { npm } from "../acp/install";
import { answerOf, isWindows, ofWindows } from "../programs";
import type { Updater } from "../server/updates";
import { bytesAt, fileAt } from "../store/download";
import { removeFolder, tidyAway, whole } from "../store/held";
import { readJson, replaceFile } from "../store/json-file";
import { askNode } from "./ask-node";
import { end, find, type Here, logOf, start } from "./background";
import { openDesktop } from "./desktop";
import { commandFor, KIND, type Place, placeOf } from "./program-place";
import { startUnseen } from "./service";

const NAME = "@veynode/cli";
/** A program that starts and then fails does so before this. */
const STAYS_MS = 5000;
const UNPACK_MS = 5 * 60_000;
/** The virus scanner of Windows reads all of a new program before it starts. */
const TRY_MS = 60_000;
/** More than another version takes to be put in place, or to be taken back. */
const CHANGED_MS = 10 * 60_000;
const LOOK_MS = 500;
const NOT_PUT = "It could not be put in the place of this one";
/** A version becomes the name of a folder. */
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** What npm says of a version. `vn`: the SHA-256 of the program for each kind of computer. */
type About = { version: string; dist: { integrity: string }; vn?: Record<string, string> };
type Refused = NonNullable<Updater["refused"]>;

/** Why a version is not the one that runs: written by who tried it, and read by the one that was put back. */
const refusedFile = (home: string) => join(home, "update.json");

const aboutOf = async (which: string): Promise<About | undefined> => {
  const about = JSON.parse(Buffer.from(await bytesAt(new URL(`${npm()}/${NAME}/${which}`))).toString()) as About;
  return VERSION.test(about.version) && about.vn?.[KIND] ? about : undefined;
};

/** The newest one for this kind of computer. Who has a version before its time gets the next of these too. */
async function newest(now = own): Promise<string | undefined> {
  const tags = now.includes("-") ? ["latest", "next"] : ["latest"];
  const found = await Promise.all(
    // There may be no `next`.
    tags.map((tag) => (tag === "latest" ? aboutOf(tag) : aboutOf(tag).catch(() => undefined))),
  );
  const versions = found.flatMap((about) => (about ? [about.version] : []));
  const last = versions.sort(Bun.semver.order).at(-1);
  return last !== undefined && Bun.semver.order(last, now) > 0 ? last : undefined;
}

/** Gets a package of npm into a folder. `sum`: what its SHA-256 has to be, else npm's own is taken. */
async function unpackAt(folder: string, name: string, about: About, sum?: string, onShare?: (share: number) => void) {
  // Git brings another one, which takes `C:` for the name of a computer.
  const tar = isWindows ? ofWindows("tar.exe") : "tar";
  mkdirSync(folder, { recursive: true });
  const file = join(folder, ".archive");
  const url = new URL(`${npm()}/${name}/-/${name.split("/")[1]}-${about.version}.tgz`);
  const hash = await fileAt(url, file, sum === undefined ? "sha512" : "sha256", onShare);
  const isRight =
    sum === undefined ? about.dist.integrity === `sha512-${hash.toString("base64")}` : hash.toString("hex") === sum;
  if (!isRight) throw new Error("What came is not what was published");
  const said = await answerOf([tar, "-xzf", file, "-C", folder, "--strip-components", "1"], process.env, UNPACK_MS);
  await removeFolder(file);
  if (said?.code !== 0)
    throw new Error(`It could not be unpacked: ${said?.text.trim() || "tar is missing or did not end as it should"}`);
}

/** Has a version ready in its folder, all of it or nothing. */
async function get(place: Place, version: string, onShare: (share: number) => void): Promise<void> {
  const folder = place.folderOf(version);
  if (existsSync(folder)) return;
  // What was cut off, and with npm an earlier one that never got its turn.
  for (const name of existsSync(dirname(folder)) ? readdirSync(dirname(folder)) : [])
    if (place.hasCommand || name.includes(".new-")) tidyAway(join(dirname(folder), name));
  const about = await aboutOf(version);
  const sum = about?.vn?.[KIND];
  if (!about || sum === undefined) throw new Error(`There is no ${version} for this kind of computer`);
  await whole(folder, async (at) => {
    const program = join(at, place.program);
    if (place.hasCommand) {
      await unpackAt(at, NAME, about);
      // As npm does with a command.
      chmodSync(join(at, "vn.js"), 0o755);
    }
    await unpackAt(dirname(program), `${NAME}-${KIND}`, about, sum, onShare);
    const said = await answerOf([program, "version"], process.env, TRY_MS);
    if (said?.text.trim() !== version) throw new Error("It does not run on this computer");
    // The command has this name, and the program looks for its parts beside itself.
    if (isWindows && !place.hasCommand) linkSync(program, join(at, "vn.exe"));
  });
}

/** What the node uses. Undefined where this is no installed program. */
export function updaterFor(here: Here, isBackground: boolean, hasWindow: () => boolean): Updater | undefined {
  if (!Bun.isStandaloneExecutable) return undefined;
  const { root, home } = here;
  const at = process.execPath;
  const place = placeOf(at, root);
  const why = "why" in place ? place.why : isBackground ? undefined : "terminal";
  const updater: Updater = {
    version: own,
    refused: readJson<Refused>(refusedFile(home)),
    newest: async () => {
      const version = await newest();
      if (why !== undefined) {
        const command = commandFor(at, why, version ?? own, root);
        updater.byHand = { why, command, ...(isWindows && { inPowerShell: true }) };
      }
      return version;
    },
    get: (version, onShare) => get(place as Place, version, onShare),
    change: async (version) => {
      const words = ["replace", version, ...(hasWindow() ? ["window"] : [])];
      const failed = () => readJson<Refused>(refusedFile(home))?.why;
      if (isWindows) {
        rmSync(refusedFile(home), { force: true });
        // It writes the log itself, and nothing else says when it has ended.
        await startUnseen([at, ...words]);
        for (const until = Date.now() + CHANGED_MS; Date.now() < until && failed() === undefined;)
          await Bun.sleep(LOOK_MS);
        throw new Error(failed() ?? NOT_PUT);
      }
      const log = openSync(logOf(home), "a", 0o600);
      const { VEYNODE_HOME: _, ...env } = process.env;
      // It ends this one, so it is none of its children: it goes on like the terminals do.
      const child = Bun.spawn([at, ...words], {
        cwd: homedir(),
        // The person's shell may name another folder than the one this runs on.
        env: here.isUsual ? env : { ...env, VEYNODE_HOME: root },
        stdio: ["ignore", log, log],
        detached: true,
      });
      child.unref();
      closeSync(log);
      await child.exited;
      throw new Error(failed() ?? NOT_PUT);
    },
  };
  return updater;
}

/**
 * Ends the node that runs, puts another version in its place and starts that. When it does not start, the old one is put
 * back and started again. It is a process beside the node: see `change` above.
 */
export async function replace(here: Here, version: string, hasWindow: boolean): Promise<void> {
  const file = refusedFile(here.home);
  const refuse = (error: unknown) => {
    const why = error instanceof Error ? error.message : String(error);
    console.error(`Veynode ${version} did not take the place of ${own}: ${why}`);
    replaceFile(file, `${JSON.stringify({ version, why } satisfies Refused)}\n`);
  };
  rmSync(file, { force: true });
  let ready: Awaited<ReturnType<Place["prepare"]>>;
  try {
    const place = placeOf(process.execPath, here.root);
    if ("why" in place) throw new Error("Its place cannot be changed");
    ready = await place.prepare(version);
  } catch (error) {
    // The old one still runs, and reads this.
    refuse(error);
    process.exit(1);
  }
  console.log(`Veynode ${version} takes the place of ${own}`);
  await end(here, true);
  let placed: ReturnType<typeof ready.put> | undefined;
  try {
    placed = ready.put();
    await start({ ...here, program: [placed.program] });
    await staysUp(here, version);
  } catch (error) {
    refuse(error);
    await end(here, true).catch(() => {});
    placed?.undo();
    await start(here);
    if (hasWindow) await openDesktop(askNode(here, true));
    return;
  }
  placed.keep();
  if (hasWindow) await openDesktop(askNode(here, true));
}

async function staysUp(here: Here, version: string): Promise<void> {
  const first = await find(here);
  await Bun.sleep(STAYS_MS);
  const now = await find(here);
  if (now?.version !== version || now.pid !== first?.pid) throw new Error("It started, and then ended by itself");
}
