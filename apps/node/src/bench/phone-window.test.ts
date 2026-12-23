import type { ScreenWindow } from "@veynode/protocol";
import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PhoneWindow, placeFor } from "./phone-window";

const screen = { x: 0, y: 0, width: 1000, height: 1000 };
const area = { x: 0, y: 40, width: 1000, height: 900 };

test("a window has the shape of the phone's page, no higher than the screen has room", () => {
  expect(placeFor({ width: 400, height: 700 }, area)).toEqual({ x: 260, y: 40, width: 480, height: 840 });
  expect(placeFor({ width: 400, height: 900 }, area)).toEqual({ x: 300, y: 40, width: 400, height: 900 });
});

test("the window in front is given the shape, its dialog is not, and all go back at the end", async () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-phone-"));
  const [front, hands, did, says] = ["front", "hands", "did", "says"].map((name) => join(home, name)) as [
    string,
    string,
    string,
    string,
  ];
  // Says what the test writes into the file, and then what the moves have led to.
  writeFileSync(front, `#!/bin/sh\ntail -n +1 -f '${says}' &\ncat >/dev/null\nkill $!\n`, { mode: 0o755 });
  writeFileSync(hands, `#!/bin/sh\necho $1 $3 $4 $5 $6 $7 >>'${did}'\n`, { mode: 0o755 });
  writeFileSync(says, "");
  const done = () => (existsSync(did) ? readFileSync(did, "utf8").trim().split("\n") : []);
  const look = (window: number, frame: object, more = {}) =>
    writeFileSync(says, `${JSON.stringify({ screen, area, window, app: 5, frame, ...more })}\n`, { flag: "a" });
  const told: (ScreenWindow | null)[] = [];
  const until = async (isSo: () => boolean) => {
    while (!isSo()) await Bun.sleep(5);
  };
  const phone = new PhoneWindow({ front, hands: [hands] });
  try {
    look(1, { x: 1200, y: 50, width: 700, height: 500 });
    phone.fit({ width: 400, height: 700 }, (now) => told.push(now));
    await until(() => done().length === 2);
    look(1, { x: 260, y: 40, width: 480, height: 840 });
    await until(() => told.length === 1);
    const at = { x: 0.26, y: 0.04, width: 0.48, height: 0.84 };
    expect(told).toEqual([{ window: 1, at }]);
    // A dialog in it, with a menu: the page still shows all of the window.
    look(2, { x: 300, y: 100, width: 300, height: 200 }, { menu: { x: 700, y: 100, width: 200, height: 200 } });
    await until(() => told.length === 2);
    expect(told[1]).toEqual({ window: 1, at, menu: { x: 0.7, y: 0.1, width: 0.2, height: 0.2 } });
    // On another display, which the page does not see.
    look(3, { x: 1000, y: 0, width: 2000, height: 1000 }, { isFull: true });
    await until(() => told.length === 3);
    expect(told[2]).toBeNull();
    await phone.end();
    expect(done()).toEqual([
      ...["move-window w-1 --x=260 --y=40", "resize-window w-1 --width 480 --height 840"],
      ...["move-window w-1 --x=1200 --y=50", "resize-window w-1 --width 700 --height 500"],
    ]);
  } finally {
    await phone.end();
    rmSync(home, { recursive: true, force: true });
  }
});
