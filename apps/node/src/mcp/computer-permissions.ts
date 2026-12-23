import type { ComputerPermission } from "@veynode/protocol";
import { existsSync } from "node:fs";

const PAGES: Record<ComputerPermission, string> = {
  accessibility: "Privacy_Accessibility",
  screen_recording: "Privacy_ScreenCapture",
};

/** `program`: the one macOS gives its permissions to. `guide`: the window that shows the person how. */
export type PermissionHolder = { program: string; guide: string };

let guiding: Bun.Subprocess | undefined;

/** Opens the page of System Settings where the person gives a permission, on this computer, and shows them how. */
export function openPermission(permission: ComputerPermission, holder: PermissionHolder | undefined): void {
  if (process.platform !== "darwin") return;
  // Once it has asked, it is in the list there, or macOS offers it behind the +.
  if (holder) Bun.spawnSync([holder.program, "--ask", permission], { timeout: 5000 });
  Bun.spawn(["/usr/bin/open", `x-apple.systempreferences:com.apple.preference.security?${PAGES[permission]}`]);
  if (!holder || !existsSync(holder.guide)) return;
  guiding?.kill();
  guiding = Bun.spawn([holder.guide, holder.program, permission], { stdio: ["ignore", "ignore", "ignore"] });
}
