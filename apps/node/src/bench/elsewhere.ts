import { readFileSync, readlinkSync } from "node:fs";
import { isAbsolute, join } from "node:path";

/** Folders that call another computer as soon as someone looks into them, where these are in use. */
const CALLS = /^\/(net|afs)$/;
/** How a disk of another computer is there. */
const REMOTE = /^(nfs|smb|cifs|afpfs|webdav|afs|autofs|ceph|lustre|fuse\.(sshfs|rclone|s3fs|gvfsd|glusterfs|davfs))/;
/** A program can have any there. Whose it says it is: `host:/folder`, `me@host:`. */
const PROGRAM = /fuse/;
const HOST = /^([^/\s:]+:\/|[^/\s:]+@[^/\s:]+:)/;
/** On a Mac nothing says which program it is. The names from their settings have a colon as well: `host:`, `drive:folder`. */
const SOME_PROGRAM = /^(macfuse|osxfuse(fs)?|fuse)$/;
const NAME = /^[^/:]+:[^:]*$/;

/** So long the list of disks is believed: asking for it takes some ms, and answers come many times a second. */
const KNOWN_MS = 10_000;
const MOST_LINKS = 32;

/** On a Mac what is in the root is also in this folder, and no link says so. */
const DATA = /^\/system\/volumes\/data(?=\/)/;

const alike = (path: string) => path.normalize("NFC").toLowerCase().replace(DATA, "");

/** The folders with a disk of another computer in them, from what `mount` or Linux says there is. */
export function remoteIn(disks: string): Set<string> {
  const folders = new Set<string>();
  for (const line of disks.split("\n")) {
    const [, from, at, type] =
      /^(.*) on (\/.*) \(([^,)]+)/.exec(line) ?? /^(\S+) (\/\S*) (\S+) \S+ \d+ \d+$/.exec(line) ?? [];
    if (from === undefined || at === undefined || type === undefined) continue;
    const folder = alike(at.replace(/\\(\d{3})/g, (_, code: string) => String.fromCharCode(Number.parseInt(code, 8))));
    // Of several in one folder the last is the one that is seen.
    const isRemote =
      REMOTE.test(type) || (PROGRAM.test(type) && HOST.test(from)) || (SOME_PROGRAM.test(type) && NAME.test(from));
    if (isRemote) folders.add(folder);
    else folders.delete(folder);
  }
  return folders;
}

let known: { at: number; folders: Set<string> } | undefined;

/** Neither way looks at the disks themselves, which could take for ever. */
function remoteFolders(): Set<string> {
  if (known && performance.now() - known.at < KNOWN_MS) return known.folders;
  let disks = "";
  try {
    disks =
      process.platform === "darwin"
        ? Bun.spawnSync(["/sbin/mount"], { timeout: 1000 }).stdout.toString()
        : readFileSync("/proc/self/mounts", "utf8");
  } catch {
    // Then it is only known by its name.
  }
  known = { at: performance.now(), folders: remoteIn(disks) };
  return known.folders;
}

/**
 * Whether what a path leads to is on another computer. That one may be slow or gone, and all of the node waits for it;
 * and an agent may have been made to name it. So nobody looks there without a press.
 */
export function isElsewhere(path: string, remote = remoteFolders()): boolean {
  const left = path.split("/");
  let here = "/";
  for (let links = 0; left.length > 0;) {
    const next = join(here, left.shift()!);
    if (CALLS.test(alike(next)) || remote.has(alike(next))) return true;
    // Only what is on this computer is looked at.
    const to = linkAt(next);
    if (to === undefined) here = next;
    else if (++links > MOST_LINKS) return true;
    else {
      left.unshift(...to.split("/"));
      if (isAbsolute(to)) here = "/";
    }
  }
  return false;
}

function linkAt(path: string): string | undefined {
  try {
    return readlinkSync(path);
  } catch {
    return undefined;
  }
}
