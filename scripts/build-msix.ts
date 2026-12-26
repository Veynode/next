/**
 * Puts together what is in the MSIX package for Windows, as a folder that Microsoft's `makeappx pack /d <folder>` packs:
 * `bun scripts/build-msix.ts <folder> <runtime> <code> <electron> <arm64 | x64>`. `runtime`: the unpacked package
 * `@veynode/cli-win32-…`. `code`: what build-code.ts made. `electron`: its unpacked release for Windows. The Store signs it.
 * `VEYNODE_MSIX_NAME` and `VEYNODE_MSIX_PUBLISHER` are what Partner Center says of the app; without them it is a trial.
 */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

import { version } from "../apps/node/package.json";
import { buildOutside } from "./build-outside";
import { buildStarter } from "./build-store-starter";

const [out, runtime, code, electron] = process.argv.slice(2, 6).map((path) => resolve(path)) as [
  string,
  string,
  string,
  string,
];
const kind = process.argv[6] === "x64" ? "x64" : "arm64";
const name = process.env.VEYNODE_MSIX_NAME ?? "Veynode.Trial";
const publisher = process.env.VEYNODE_MSIX_PUBLISHER ?? "CN=Veynode Trial";
/** The one that bench/web/electron.ts wants. */
const ELECTRON = "45.8.2";

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "assets"), { recursive: true });
cpSync(runtime, out, { recursive: true });
rmSync(join(out, "package.json"), { force: true });
cpSync(code, join(out, "code"), { recursive: true });
const browser = join(out, "electron", ELECTRON);
cpSync(electron, browser, { recursive: true });
for (const file of ["package.json", "main.js"])
  cpSync(join(code, "window/starter", file), join(browser, "resources/app", file));

await Promise.all(
  Object.entries({ open: "desktop", background: "start", store: "start" }).map(([program, words]) =>
    buildStarter(join(out, `${program}.exe`), words, kind),
  ),
);

await Promise.all([
  buildOutside(join(out, "outside.exe"), kind),
  buildOutside(join(out, "outside-agent.exe"), kind, "VEYNODE_AGENT"),
]);

const icon = resolve(import.meta.dir, "../apps/web/public/icon-512.png");
for (const [file, size] of [
  ["store", 50],
  ["small", 44],
  ["medium", 150],
] as const)
  await Bun.$`sips -z ${size} ${size} ${icon} --out ${join(out, "assets", `${file}.png`)}`.quiet();

// The Store wants 0 at the end.
const number = `${process.env.VEYNODE_MSIX_VERSION ?? version.split("-")[0]}.0`;
await Bun.write(
  join(out, "AppxManifest.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:uap3="http://schemas.microsoft.com/appx/manifest/uap/windows10/3"
  xmlns:desktop="http://schemas.microsoft.com/appx/manifest/desktop/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap uap3 desktop rescap">
  <Identity Name="${name}" Publisher="${publisher}" Version="${number}" ProcessorArchitecture="${kind}" />
  <Properties>
    <DisplayName>Veynode</DisplayName>
    <PublisherDisplayName>Veynode</PublisherDisplayName>
    <Logo>assets\\store.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.22000.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources><Resource Language="en-us" /></Resources>
  <Applications>
    <Application Id="Veynode" Executable="open.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="Veynode" Description="Your coding agents, terminals and desktops in one place"
        BackgroundColor="transparent" Square150x150Logo="assets\\medium.png" Square44x44Logo="assets\\small.png" />
      <Extensions>
        <uap3:Extension Category="windows.appExecutionAlias" Executable="veynode.exe" EntryPoint="Windows.FullTrustApplication">
          <uap3:AppExecutionAlias><desktop:ExecutionAlias Alias="vn.exe" /></uap3:AppExecutionAlias>
        </uap3:Extension>
        <desktop:Extension Category="windows.startupTask" Executable="background.exe" EntryPoint="Windows.FullTrustApplication">
          <desktop:StartupTask TaskId="Veynode" Enabled="true" DisplayName="Veynode" />
        </desktop:Extension>
      </Extensions>
    </Application>
  </Applications>
  <Capabilities>
    <Capability Name="internetClient" />
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
`,
);
