/**
 * Puts the programs that are not ours beside the compiled node: agent-desktop, for computer use, agent-browser, for web
 * pages, and the engine of screen-relay, for the desktop. On a Mac also the two programs that hold the permissions, for
 * computer use and the desktop and for all else, the one that knows the displays and the one that knows the apps, and
 * elsewhere the one that hears both Ctrl keys.
 * `bun scripts/bring-programs.ts <dist>`, after the node itself is built there.
 *
 * With `VEYNODE_SIGN_IDENTITY`, a "Developer ID Application" certificate in the keychain, it signs them all and the node.
 */
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { buildMacIcon } from "./build-mac-icon";
import { buildDisplays } from "./build-displays";
import { buildMacApps } from "./build-mac-apps";
import { buildNotices } from "./build-notices";
import { buildHolders } from "./build-holder";
import { buildScreenRelay } from "./build-screen-relay";
import { buildWindowKeys } from "./build-window-keys";
import { download } from "./download";

const dist = resolve(process.argv[2] ?? "");
/** The kind of computer it is for, as in `VEYNODE_TARGET=bun-linux-x64-baseline`. */
const kind =
  process.env.VEYNODE_TARGET?.replaceAll(/^bun-|-baseline$/g, "").replace("windows", "win32") ||
  `${process.platform}-${process.arch}`;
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

const browser = join(dist, "browser");
rmSync(browser, { recursive: true, force: true });
mkdirSync(browser, { recursive: true });
await Bun.write(join(browser, `agent-browser${end}`), await agentBrowser());
chmodSync(join(browser, `agent-browser${end}`), 0o755);
cpSync(join(import.meta.dir, "../apps/node/node_modules/agent-browser/skill-data"), join(browser, "skills"), {
  recursive: true,
  dereference: true,
});

/**
 * The program for that kind of computer, which is a package of its own. Bun installs only the one for this computer, so
 * it comes from npm, as bun.lock has its sum.
 */
async function agentBrowser(): Promise<Blob> {
  // For Windows there is one kind, which also runs on an ARM processor.
  const its = end ? "win32-x64-msvc" : `${kind}${kind.startsWith("linux-") ? "-gnu" : ""}`;
  const name = `@agent-browser/cli-${its}`;
  const lock = readFileSync(join(import.meta.dir, "../bun.lock"), "utf8");
  const [, version, sum] = lock.match(new RegExp(`"${name}": \\["${name}@([^"]+)", "", .*"sha512-([^"]+)"\\]`)) ?? [];
  if (!version || !sum) throw new Error(`bun.lock has no ${name}`);
  const response = await download(`https://registry.npmjs.org/${name}/-/${name.split("/")[1]}-${version}.tgz`);
  const bytes = await response.bytes();
  if (new Bun.CryptoHasher("sha512").update(bytes).digest("base64") !== sum)
    throw new Error(`${name} is not what bun.lock says`);
  const program = (await new Bun.Archive(bytes).files()).get(`package/bin/agent-browser${end}`);
  if (!program) throw new Error(`${name} has no program`);
  return program;
}

/** A version to give away has all there is. Who builds only for this computer needs no Zig, unless it is a Mac. */
const isWhole = process.platform === "darwin" || !!process.env.VEYNODE_TARGET;
if (isWhole && (isMac || end)) await buildScreenRelay(join(dist, "screen-relay"), kind);
else console.warn("No engine for the desktop: `screen-relay install` makes one");

if (!isMac && isWhole) await buildWindowKeys(join(dist, `window-keys${end}`), kind);

const identity = process.env.VEYNODE_SIGN_IDENTITY;
if (isMac) await buildHolders(join(dist, "holder"), identity);
if (isMac) await buildNotices(join(dist, "holder/notices"), identity);
// Of the window: see build-window.ts.
if (isMac) await buildMacIcon(join(dist, "icon.icns"), dist);
if (isMac) await buildDisplays(join(dist, "displays"), identity);
if (isMac) await buildMacApps(join(dist, "mac-apps"), identity);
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
  await sign("browser/agent-browser");
  await sign("screen-relay/relay-engine");
  await sign("veynode", "--entitlements", entitlements);
  rmSync(entitlements);
}
