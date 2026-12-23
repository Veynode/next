import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { listWindows, pictureOfScreen, pictureOfWindow, smallPicture } from "./windows";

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

test.skipIf(process.platform !== "darwin")("a picture gets smaller, and a small one not larger", async () => {
  const home = mkdtempSync(join(tmpdir(), "veynode-picture-"));
  const path = join(home, "window.png");
  try {
    await Bun.write(path, Buffer.from(PIXEL, "base64"));
    await Bun.$`/usr/bin/sips -z 300 500 ${path}`.quiet();
    const widthOf = async (most: number) => {
      const { data } = await smallPicture(path, most);
      await Bun.write(join(home, "made.jpg"), Buffer.from(data, "base64"));
      const said = await Bun.$`/usr/bin/sips -g pixelWidth ${join(home, "made.jpg")}`.text();
      return Number(/pixelWidth: (\d+)/.exec(said)?.[1]);
    };
    expect(await widthOf(100)).toBe(100);
    expect(await widthOf(2000)).toBe(500);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
