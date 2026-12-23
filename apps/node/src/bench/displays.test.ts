import { expect, test } from "bun:test";

import { hasDesktop } from "./displays";

test("a Linux computer has a desktop when the node was started in one, not over SSH or on a server", () => {
  expect(hasDesktop("linux", { DISPLAY: ":0" })).toBe(true);
  expect(hasDesktop("linux", { WAYLAND_DISPLAY: "wayland-0" })).toBe(true);
  expect(hasDesktop("linux", {})).toBe(false);
  expect(hasDesktop("linux", { DISPLAY: "", WAYLAND_DISPLAY: "" })).toBe(false);
  expect(hasDesktop("linux", { DISPLAY: "localhost:10.0" })).toBe(false);
  expect(hasDesktop("darwin", {})).toBe(true);
});
