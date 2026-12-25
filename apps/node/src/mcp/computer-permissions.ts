import type { ComputerPermission, DiskAccess } from "@veynode/protocol";
import { existsSync } from "node:fs";

import { answerOf, toAllow } from "../programs";

type Permission = ComputerPermission | "full_disk";

const PAGES: Record<Permission, string> = {
  accessibility: "Privacy_Accessibility",
  screen_recording: "Privacy_ScreenCapture",
  full_disk: "Privacy_AllFiles",
};

/** `program`: the one macOS gives its permissions to. `guide`: the window that shows the person how. */
export type PermissionHolder = { program: string; guide: string };

let guiding: Bun.Subprocess | undefined;

/** Opens the page of System Settings where the person gives a permission, on this computer, and shows them how. */
export function openPermission(permission: Permission, holder: PermissionHolder | undefined): void {
  if (process.platform !== "darwin") return;
  // Once it has asked, it is in the list there, or macOS offers it behind the +.
  if (holder) Bun.spawnSync([holder.program, "--ask", permission], { timeout: 5000 });
  Bun.spawn(["/usr/bin/open", `x-apple.systempreferences:com.apple.preference.security?${PAGES[permission]}`]);
  if (!holder || !existsSync(holder.guide)) return;
  guiding?.kill();
  guiding = Bun.spawn([holder.guide, holder.program, permission], { stdio: ["ignore", "ignore", "ignore"] });
}

/** `hasFullDisk`: whether the node has it already, and not only its holder. */
export type AccessHolder = PermissionHolder & { hasFullDisk: () => boolean };

/** How it stands with Full Disk Access. Null where it is not Veynode's own program that macOS would give it to. */
export async function diskAccess(holder: AccessHolder | undefined): Promise<DiskAccess | null> {
  if (!holder) return null;
  const said = await answerOf([holder.program, "--check", "full_disk"], process.env);
  const isAllowed = said?.code === 0;
  return {
    program: toAllow(holder.program),
    state: !isAllowed ? "missing" : holder.hasFullDisk() ? "allowed" : "restart",
  };
}
