import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { SHOW_RESULT, showTool } from "./show-tool";
import { runTool } from "./tool";

const folder = mkdtempSync(join(tmpdir(), "vn-show-"));
afterAll(() => rmSync(folder, { recursive: true }));

test("a picture is shown as it is, a video has a card, and what nobody could see is refused", async () => {
  writeFileSync(join(folder, "a.png"), "picture");
  writeFileSync(join(folder, "a b.mp4"), "video");
  writeFileSync(join(folder, "a.html"), "<p>");
  writeFileSync(join(folder, "a.zip"), new Uint8Array([1, 0, 2]));
  const show = (args: Record<string, unknown>) => runTool([showTool(folder)], SHOW_RESULT, args);
  expect((await show({ file: "a.png" })).content[0]).toMatchObject({ type: "image", mimeType: "image/png" });
  expect((await show({ file: "a b.mp4", title: "The tour" })).content[0]).toEqual({
    type: "resource_link",
    uri: pathToFileURL(join(folder, "a b.mp4")).href,
    ...{ name: "a b.mp4", title: "The tour", size: 5 },
  });
  expect((await show({ url: "http://localhost:5173/a" })).content[0]).toMatchObject({ name: "localhost:5173" });
  for (const args of [
    { file: "a.html" },
    { file: "a.zip" },
    { file: "gone.mp4" },
    {},
    { file: "a.png", url: "http://a.b" },
  ])
    expect((await show(args)).isError).toBe(true);
});
