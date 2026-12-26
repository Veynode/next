import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { desktopEntry, giveIcon, placeApp, placed, placedApp, removePlaced, takeName } from "./app-place";

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), "vn-place-"))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

test("a command stays the same words in the menu of a Linux desktop", () => {
  const entry = desktopEntry(["/home/ann lee/100%/$HOME/vn", "desktop"], "/icon.png");
  expect(entry).toContain(String.raw`Exec="/home/ann lee/100%%/\\$HOME/vn" "desktop"` + "\n");
});

test.skipIf(process.platform !== "darwin")("the app keeps its place, and leaves another Veynode alone", async () => {
  const [from, starter] = [join(folder, "made/Veynode.app"), join(folder, "starter")];
  const [apps, others] = [join(folder, "mine"), join(folder, "all")];
  mkdirSync(join(from, "Contents"), { recursive: true });
  writeFileSync(join(from, "Contents/Info.plist"), '<plist version="1.0"><dict/></plist>');
  mkdirSync(starter);
  writeFileSync(join(starter, "main.js"), "1");
  const old = join(others, "Veynode.app");
  mkdirSync(old, { recursive: true });
  const place = (version: string) => placeApp({ from, version, starter, apps }, others);

  await place("1.0.0");
  const next = join(apps, "Veynode Next.app");
  expect([placed(apps), placedApp(apps, "1.0.0"), placedApp(apps, "2.0.0")]).toEqual([next, next, undefined]);
  await takeName(apps, others);
  expect(placed(apps)).toBe(next);
  writeFileSync(join(starter, "main.js"), "2");
  await place("2.0.0");
  expect([placed(apps), placedApp(apps, "2.0.0")]).toEqual([next, next]);
  expect(readFileSync(join(next, "Contents/Resources/app/main.js"), "utf8")).toBe("2");

  // Once the other one is gone the name is free.
  rmSync(old, { recursive: true });
  await takeName(apps, others);
  const named = join(apps, "Veynode.app");
  expect([placed(apps), existsSync(next)]).toEqual([named, false]);
  expect(readFileSync(join(named, "Contents/Info.plist"), "utf8")).toContain("<string>Veynode</string>");

  mkdirSync(next);
  await removePlaced(apps);
  expect([existsSync(named), existsSync(next)]).toEqual([false, true]);
});

test("an app that is there gets the icon of a newer Veynode, and is left alone when it has it", async () => {
  const [app, icon] = [join(folder, "Veynode.app"), join(folder, "icon.icns")];
  const at = join(app, "Contents/Resources/electron.icns");
  mkdirSync(join(app, "Contents/Resources"), { recursive: true });
  writeFileSync(at, "old");
  writeFileSync(icon, "new");
  const long = new Date(1000);
  utimesSync(app, long, long);

  await giveIcon(app, icon);
  expect(readFileSync(at, "utf8")).toBe("new");
  expect(statSync(app).mtimeMs).toBeGreaterThan(1000);
  utimesSync(app, long, long);
  await giveIcon(app, icon);
  expect(statSync(app).mtimeMs).toBe(1000);
});
