import type { ScreenDisplay } from "@veynode/protocol";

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
  if (program === undefined) return [];
  try {
    const child = Bun.spawn([program], { stdin: "ignore", stderr: "ignore", timeout: LOOK_MS });
    const said: unknown = JSON.parse(await new Response(child.stdout).text());
    return Array.isArray(said) ? said : [];
  } catch {
    return [];
  }
}
