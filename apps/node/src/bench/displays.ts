import type { ScreenDisplay } from "@veynode/protocol";
import { dlopen, FFIType, ptr } from "bun:ffi";

import { isWindows } from "../programs";

const LOOK_MS = 3_000;

/**
 * Whether this computer has a desktop. On Linux that is the one the node was started in: the engine that records it
 * finds it by the same names. One with a computer before the colon is on that computer, as over SSH.
 */
export function hasDesktop(system: string = process.platform, env = process.env): boolean {
  return system !== "linux" || Boolean(env.WAYLAND_DISPLAY) || /^(unix)?:/.test(env.DISPLAY ?? "");
}

/** The displays to choose from, the main one first. `program`: scripts/build-displays.ts makes it, for a Mac. */
export async function listDisplays(program: string | undefined): Promise<ScreenDisplay[]> {
  if (isWindows) return displaysOfWindows();
  if (program === undefined) return [];
  try {
    const child = Bun.spawn([program], { stdin: "ignore", stderr: "ignore", timeout: LOOK_MS });
    const said: unknown = JSON.parse(await new Response(child.stdout).text());
    return Array.isArray(said) ? said : [];
  } catch {
    return [];
  }
}

/** Of a DISPLAY_DEVICEW: where its name and its state are, and how long it is. */
const NAME_AT = 4;
const NAME_LETTERS = 32;
const STATE_AT = 324;
const DEVICE_BYTES = 840;
const ON_DESKTOP = 0x1;
const MAIN = 0x4;

/** By the names under which the engine knows them, such as `\\.\DISPLAY1`. */
function displaysOfWindows(): ScreenDisplay[] {
  const { symbols, close } = dlopen("user32.dll", {
    EnumDisplayDevicesW: { args: [FFIType.ptr, FFIType.u32, FFIType.ptr, FFIType.u32], returns: FFIType.bool },
  });
  const found: (ScreenDisplay & { isMain: boolean })[] = [];
  const device = Buffer.alloc(DEVICE_BYTES);
  device.writeUInt32LE(DEVICE_BYTES);
  for (let i = 0; symbols.EnumDisplayDevicesW(null, i, ptr(device), 0); i++) {
    const state = device.readUInt32LE(STATE_AT);
    const [id = ""] = device.toString("utf16le", NAME_AT, NAME_AT + NAME_LETTERS * 2).split("\0");
    if (state & ON_DESKTOP) found.push({ id, name: `Display ${id.replace(/\D+/, "")}`, isMain: (state & MAIN) !== 0 });
  }
  close();
  return found.sort((a, b) => Number(b.isMain) - Number(a.isMain)).map(({ id, name }) => ({ id, name }));
}
