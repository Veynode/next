/**
 * Puts the programs that are not ours beside the compiled node: agent-desktop, for computer use, and the engine of
 * screen-relay, for the desktop. On a Mac also the program that holds the permissions for the two, and the one that
 * knows the window in front. `bun scripts/bring-programs.ts <dist>`, after the node itself is built there.
 *
 * With `VEYNODE_SIGN_IDENTITY`, a "Developer ID Application" certificate in the keychain, it signs them all and the node.
 */
import { chmodSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { buildFrontWindow } from "./build-front-window";
import { buildHolder } from "./build-holder";
import { buildScreenRelay } from "./build-screen-relay";

const dist = resolve(process.argv[2] ?? "");
/** The kind of computer it is for, as in `VEYNODE_TARGET=bun-linux-x64-baseline`. */
const kind = process.env.VEYNODE_TARGET?.replaceAll(/^bun-|-baseline$/g, "") || `${process.platform}-${process.arch}`;
const isMac = kind.startsWith("darwin-");
const end = kind.startsWith("win32-") ? ".exe" : "";

const from = join(import.meta.dir, "../apps/node/node_modules/agent-desktop");
const to = join(dist, "computer");
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
/** What it is called in its package, and what it looks for beside itself. */
const programs = [
  [`agent-desktop-${kind}${end}`, `agent-desktop${end}`],
  [`agent-desktop-macos-helper-${kind}`, "agent-desktop-macos-helper"],
  [`agent-desktop-linux-clipboard-owner-${kind}`, "agent-desktop-linux-clipboard-owner"],
] as const;
for (const [name, called] of programs) {
  const program = join(from, "bin", name);
  if (!existsSync(program)) continue;
  cpSync(program, join(to, called));
  chmodSync(join(to, called), 0o755);
}
if (!existsSync(join(to, `agent-desktop${end}`)))
  console.warn(`No computer use on ${kind}: agent-desktop has no program for it`);

if (isMac) await buildScreenRelay(join(dist, "screen-relay"));
else console.warn("No engine for the desktop: it is only built for macOS yet. `screen-relay install` makes one");

const identity = process.env.VEYNODE_SIGN_IDENTITY;
if (isMac) await buildHolder(join(dist, "holder"), identity);
if (isMac) await buildFrontWindow(join(dist, "front-window"), identity);
if (isMac && identity) {
  // Bun compiles while it runs, which macOS otherwise forbids a signed program.
  const entitlements = join(tmpdir(), `veynode-${process.pid}.plist`);
  const may = ["allow-jit", "allow-unsigned-executable-memory", "disable-library-validation"];
  writeFileSync(
    entitlements,
    `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>${may
      .map((name) => `<key>com.apple.security.cs.${name}</key><true/>`)
      .join("")}</dict></plist>`,
  );
  const sign = (path: string, ...more: string[]) =>
    // Only Apple's time makes it good for notarization. A signature of nobody's cannot have it.
    Bun.$`codesign --force --options runtime ${identity === "-" ? "--timestamp=none" : "--timestamp"} --sign ${identity} ${more} ${join(dist, path)}`.quiet();
  await sign("computer/agent-desktop-macos-helper");
  await sign("computer/agent-desktop");
  await sign("screen-relay/relay-engine");
  await sign("veynode", "--entitlements", entitlements);
  rmSync(entitlements);
}
