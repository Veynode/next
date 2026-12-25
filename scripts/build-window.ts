/**
 * Builds what Electron runs for `vn desktop` and for the web pages in the tabs, and what records these in other
 * browsers (`apps/node/src/main/window/`), into the folder that is given. On a Mac with the icon that its Dock shows:
 * other systems cannot make one.
 */
import { mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

export async function buildWindow(folder: string): Promise<void> {
  const from = resolve(import.meta.dir, "../apps/node/src/main/window");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(join(folder, "starter"), { recursive: true });
  const build = async (names: string[], outdir: string, how: Partial<Bun.BuildConfig> = {}) => {
    const entrypoints = names.map((name) => join(from, `${name}.ts`));
    // What has no Node.js may only ask for `electron`.
    const usual = { target: "node", format: "cjs", minify: true, external: ["electron"] } as const;
    await Bun.build({ ...usual, ...how, entrypoints, outdir });
  };
  await build(["main", "preload", "recorder"], folder);
  await build(["starter"], join(folder, "starter"));
  await Bun.$`mv ${join(folder, "starter/starter.js")} ${join(folder, "starter/main.js")}`;
  await Bun.write(join(folder, "starter/package.json"), JSON.stringify({ name: "Veynode", main: "main.js" }));
  // The folder it is in may say something else of its files.
  await Bun.write(join(folder, "package.json"), JSON.stringify({ type: "commonjs" }));
  await Bun.write(join(folder, "empty.html"), "<!doctype html>\n<title>Veynode</title>\n");
  // What records a page in a browser of the person: see bench/web/recorder.ts.
  const extension = join(folder, "extension");
  await build(["extension"], extension, { target: "browser", format: "iife" });
  await Bun.write(join(extension, "page.html"), '<!doctype html>\n<script src="extension.js"></script>\n');
  const manifest = {
    ...{ manifest_version: 3, name: "Veynode", version: "1", permissions: ["tabCapture", "debugger"] },
    background: { service_worker: "extension.js" },
    // The first one with `toBase64`, which its frames need. An older one does not take the extension.
    minimum_chrome_version: "140",
    // Its id comes from this: `ID` of recorder.ts.
    key: btoa("Veynode"),
  };
  await Bun.write(join(extension, "manifest.json"), JSON.stringify(manifest));
  const icon = resolve(import.meta.dir, "../apps/web/public/icon-512.png");
  // Of its window elsewhere.
  await Bun.write(join(folder, "icon.png"), Bun.file(icon));
  await Bun.write(join(folder, "icon.ico"), Bun.file(resolve(import.meta.dir, "../apps/web/public/favicon.ico")));
  if (process.platform !== "darwin") return;
  const icons = join(folder, "icon.iconset");
  mkdirSync(icons);
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of size === 512 ? [1] : [1, 2])
      await Bun.$`sips -z ${size * scale} ${size * scale} ${icon} --out ${join(icons, `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`)}`.quiet();
  await Bun.$`iconutil -c icns ${icons} -o ${join(folder, "icon.icns")}`;
  rmSync(icons, { recursive: true });
}

if (import.meta.main) await buildWindow(resolve(process.argv[2]!));
