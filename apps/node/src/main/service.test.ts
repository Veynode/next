import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { keepRunning, launchdPlist, systemdUnit, windowsLine } from "./service";

const service = { command: ['/home/me & co/50% $HOME "x"/vn', "run"], log: "/home/me/a b%.log" };

test("what is special to launchd and systemd in a path stays a part of the path", () => {
  expect(launchdPlist(service)).toContain(
    '<array><string>/home/me &amp; co/50% $HOME "x"/vn</string><string>run</string></array>',
  );
  const unit = systemdUnit(service, { DISPLAY: ":0", XAUTHORITY: "/run/$1/50%" });
  expect(unit).toContain('ExecStart="/home/me & co/50%% $$HOME \\"x\\"/vn" "run"\n');
  expect(unit).toContain('Environment="DISPLAY=:0"\nEnvironment="XAUTHORITY=/run/$1/50%%"\n');
  expect(unit).toContain("StandardOutput=append:/home/me/a b%%.log\n");
});

test("Windows keeps a command as one text, in which a path stays one word", () => {
  expect(windowsLine(["C:\\Users\\Me & Co\\vn.exe", "run"])).toBe('"C:\\Users\\Me & Co\\vn.exe" run');
});

test("one that fails is started again, until it ends by itself or is killed", async () => {
  const folder = mkdtempSync(join(tmpdir(), "veynode-keep-"));
  const count = join(folder, "count");
  const run = async (last: number) => {
    rmSync(count, { force: true });
    const script = `const { appendFileSync, readFileSync } = require("node:fs"); appendFileSync(process.argv[1], ".");
      process.exit(readFileSync(process.argv[1]).length < 3 ? 7 : ${last})`;
    await keepRunning([process.execPath, "-e", script, count], 1);
    return readFileSync(count, "utf8").length;
  };
  try {
    expect(await run(0)).toBe(3);
    expect(await run(1)).toBe(3);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
