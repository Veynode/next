import { expect, test } from "bun:test";

import { launchdPlist, systemdUnit } from "./service";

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
