import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

import { listWindows, pictureOfScreen, pictureOfWindow, shrinkWith, smallPicture } from "./windows";

/** A PNG of one pixel. */
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("windows that can be seen are listed, the one in front first, and a picture is of one of them", async () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-windows-"));
  const hands = join(home, "hands");
  // Answers as agent-desktop does.
  writeFileSync(
    hands,
    `#!${process.execPath}
    const [command, which, path] = process.argv.slice(2);
    const windows = [
      { id: "w-1", app_name: "Notes", title: "List", is_focused: false, visible: true },
      { id: "w-2", app_name: "Mail", title: "Elsewhere", is_focused: false, visible: false },
      { id: "w-4", app_name: "Browser", title: "Strip", visible: true, bounds: { width: 900, height: 32 } },
      { id: "w-3", app_name: "Browser", title: "Page", is_focused: true, visible: true },
    ];
    const has = command === "list-windows" || windows.some(({ id }) => which === "--window-id=" + id);
    if (command === "screenshot" && has) await Bun.write(path, Buffer.from("${PIXEL}", "base64"));
    console.log(JSON.stringify(has ? { ok: true, data: windows } : { ok: false, error: { code: "WINDOW_NOT_FOUND" } }));
    `,
    { mode: 0o755 },
  );
  try {
    expect(await listWindows([hands])).toEqual([
      { id: "w-3", app: "Browser", title: "Page" },
      { id: "w-1", app: "Notes", title: "List" },
    ]);
    const { data, mimeType } = await pictureOfWindow([hands], "w-1");
    expect(mimeType).toStartWith("image/");
    expect(data.length).toBeGreaterThan(20);
    await expect(pictureOfWindow([hands], "w-9")).rejects.toThrow("No picture could be taken");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test.skipIf(process.platform !== "darwin")(
  "the screen is left alone while macOS would ask for the permission",
  async () => {
    const home = mkdtempSync(join(tmpdir(), "veynode-screen-"));
    const hands = join(home, "hands");
    const allow = (state: string) =>
      writeFileSync(
        hands,
        `#!${process.execPath}
      const [command, , path] = process.argv.slice(2);
      if (command === "screenshot") await Bun.write(path, Buffer.from("${PIXEL}", "base64"));
      if (command === "screenshot") await Bun.write(${JSON.stringify(join(home, "taken"))}, "");
      console.log(JSON.stringify({ ok: true, data: { screen_recording: { state: "${state}" } } }));
      `,
        { mode: 0o755 },
      );
    try {
      allow("denied");
      await expect(pictureOfScreen([hands], 800)).rejects.toThrow("No picture could be taken");
      expect(existsSync(join(home, "taken"))).toBe(false);
      allow("granted");
      expect((await pictureOfScreen([hands], 800)).data.length).toBeGreaterThan(20);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  },
);

/** A PNG of a grey window in its shadow, with round corners as macOS draws them. */
function pictured(width: number, height: number, alphaAt: (x: number, y: number) => number): Buffer {
  const lines = Array.from({ length: height }, (_, y) => [
    0,
    ...Array.from({ length: width }, (_, x) => [90, 90, 90, alphaAt(x, y)]).flat(),
  ]);
  const chunk = (name: string, data: Buffer) => {
    const whole = Buffer.concat([Buffer.alloc(4), Buffer.from(name), data, Buffer.alloc(4)]);
    whole.writeUInt32BE(data.length);
    whole.writeUInt32BE(crc32(whole.subarray(4, -4)), whole.length - 4);
    return whole;
  };
  const head = Buffer.from([0, 0, width >> 8, width & 255, 0, 0, height >> 8, height & 255, 8, 6, 0, 0, 0]);
  const parts = [
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(Buffer.from(lines.flat()))),
    chunk("IEND", Buffer.alloc(0)),
  ];
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), ...parts]);
}

/** Only where it was built since its source changed, or it may not know `shrink` yet: `bun run --cwd apps/node build`. */
const MAC_APPS = join(import.meta.dir, "../../dist/mac-apps");
const MAC_APPS_SOURCE = join(import.meta.dir, "../../../../scripts/build-mac-apps.ts");
const isBuilt =
  process.platform === "darwin" &&
  existsSync(MAC_APPS) &&
  statSync(MAC_APPS).mtimeMs >= statSync(MAC_APPS_SOURCE).mtimeMs;

test.each(isBuilt ? [undefined, MAC_APPS] : [undefined])("a picture gets smaller, not larger (%p)", async (program) => {
  const home = mkdtempSync(join(tmpdir(), "veynode-picture-"));
  try {
    shrinkWith(program);
    const sizeOf = async (png: Buffer, most: number) => {
      const path = join(mkdtempSync(join(home, "one-")), "window.png");
      writeFileSync(path, png);
      const { data } = await smallPicture(path, most);
      const { width, height } = await new Bun.Image(Buffer.from(data, "base64")).metadata();
      return [width, height];
    };
    const whole = pictured(500, 300, () => 255);
    expect(await sizeOf(whole, 100)).toEqual([100, 60]);
    expect(await sizeOf(whole, 2000)).toEqual([500, 300]);
    // Without its shadow, which is not as wide on all sides.
    const isIn = (x: number, y: number) => x >= 30 && x < 430 && y >= 10 && y < 210;
    const inShadow = pictured(500, 300, (x, y) => (isIn(x, y) ? 255 : 100));
    if (program) expect(await sizeOf(inShadow, 2000)).toEqual([400, 200]);
  } finally {
    shrinkWith(undefined);
    rmSync(home, { recursive: true, force: true });
  }
});
