import { expect, test } from "bun:test";
import { mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { isElsewhere, isShare, remoteIn } from "./elsewhere";

test("knows the disks of other computers from what the system says there is", () => {
  const mac = `/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)
/dev/disk5s1 on /Volumes/My disk (apfs, local, nodev, nosuid, journaled, noowners)
//me@nas.local/Our%20files on /Volumes/Our files (smbfs, nodev, nosuid, mounted by me)
me@host:/srv on /Users/me/srv (macfuse, nodev, nosuid, synchronous, mounted by me)
work:projects on /Users/me/work (macfuse, nodev, nosuid, synchronous, mounted by me)
encfs@macfuse0 on /Users/me/plain (macfuse, nodev, nosuid, synchronous, mounted by me)
map auto_home on /System/Volumes/Data/home (autofs, automounted, nobrowse)`;
  expect([...remoteIn(mac)]).toEqual(["/volumes/our files", "/users/me/srv", "/users/me/work", "/home"]);
  const linux = `/dev/nvme0n1p2 / ext4 rw,relatime 0 0
nas:/files /mnt/our\\040files nfs4 rw,vers=4.2 0 0
systemd-1 /home autofs rw,fd=60 0 0
/dev/sda1 /home ext4 rw 0 0
gocryptfs /home/me/plain fuse.gocryptfs rw 0 0
1:2:3 /srv/pool fuse.mergerfs rw 0 0
C:\\134 /mnt/c 9p rw,aname=drvfs 0 0`;
  expect([...remoteIn(linux)]).toEqual(["/mnt/our files"]);
});

test("finds out where a path leads without looking at another computer", () => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "veynode-elsewhere-")));
  try {
    symlinkSync("/far/away", join(folder, "link"));
    symlinkSync("link", join(folder, "again"));
    symlinkSync("round", join(folder, "round"));
    const remote = new Set(["/far"]);
    expect(isElsewhere(join(folder, "a.png"), remote)).toBe(false);
    expect(isElsewhere("/far/a.png", remote)).toBe(true);
    expect(isElsewhere(`${folder}/x/../again/a.png`, remote)).toBe(true);
    expect(isElsewhere(join(folder, "round/a.png"), remote)).toBe(true);
    expect(isElsewhere("/net/host/a.png", remote)).toBe(true);
    expect(isElsewhere("/System/Volumes/Data/Far/a.png", remote)).toBe(true);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("on Windows a path may name another computer itself", () => {
  const others = ["\\\\nas\\a", "//nas/a", "\\\\?\\UNC\\nas\\a", "\\\\.\\pipe\\a"];
  expect(others.filter(isShare)).toEqual(others);
  expect(["C:\\a", "\\\\?\\C:\\a", "/a"].filter(isShare)).toEqual([]);
});
