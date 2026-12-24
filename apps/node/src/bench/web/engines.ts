import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { find } from "../../programs";

/**
 * `apps`: the bundles on a Mac. `programs`: elsewhere, by name or by place. `folders`: where it keeps what is the
 * person's, on a Mac and elsewhere. `onlyYours`: see `WebEngines`.
 */
type Known = {
  id: string;
  name: string;
  apps: string[];
  programs: string[];
  folders: [mac: string, other: string];
  onlyYours?: true;
};
/** `folder`: with what is the person's. Nothing there is Veynode's to read but how to reach the browser: see yours.ts. */
export type FoundBrowser = { id: string; name: string; program: string; folder: string; onlyYours?: true | undefined };

/** Those that speak the DevTools protocol, the most usual first. */
const KNOWN: Known[] = [
  {
    ...{ id: "chrome", name: "Chrome", apps: ["Google Chrome"] },
    programs: ["google-chrome-stable", "google-chrome", "/opt/google/chrome/chrome"],
    folders: ["Google/Chrome", "google-chrome"],
  },
  {
    ...{ id: "edge", name: "Edge", apps: ["Microsoft Edge"], programs: ["microsoft-edge-stable", "microsoft-edge"] },
    folders: ["Microsoft Edge", "microsoft-edge"],
  },
  {
    ...{ id: "brave", name: "Brave", apps: ["Brave Browser"], programs: ["brave-browser", "brave"] },
    folders: ["BraveSoftware/Brave-Browser", "BraveSoftware/Brave-Browser"],
  },
  {
    ...{ id: "chromium", name: "Chromium", apps: ["Chromium"], programs: ["chromium", "chromium-browser"] },
    folders: ["Chromium", "chromium"],
  },
  {
    ...{ id: "chrome-beta", name: "Chrome Beta", apps: ["Google Chrome Beta"], programs: ["google-chrome-beta"] },
    folders: ["Google/Chrome Beta", "google-chrome-beta"],
  },
  {
    ...{ id: "chrome-dev", name: "Chrome Dev", apps: ["Google Chrome Dev"], programs: ["google-chrome-unstable"] },
    folders: ["Google/Chrome Dev", "google-chrome-unstable"],
  },
  {
    ...{ id: "chrome-canary", name: "Chrome Canary", apps: ["Google Chrome Canary"] },
    ...{ programs: ["google-chrome-canary"], folders: ["Google/Chrome Canary", "google-chrome-canary"] },
  },
  {
    ...{ id: "arc", name: "Arc", apps: ["Arc"], programs: [], folders: ["Arc/User Data", "arc"] },
    onlyYours: true,
  },
  {
    ...{ id: "vivaldi", name: "Vivaldi", apps: ["Vivaldi"], programs: ["vivaldi-stable", "vivaldi"] },
    ...{ folders: ["Vivaldi", "vivaldi"], onlyYours: true },
  },
  {
    ...{ id: "opera", name: "Opera", apps: ["Opera"], programs: ["opera"] },
    ...{ folders: ["com.operasoftware.Opera", "opera"], onlyYours: true },
  },
];

/** The browsers the person has installed that can show a page to Veynode. */
export function foundBrowsers(): FoundBrowser[] {
  const isMac = process.platform === "darwin";
  const kept = isMac
    ? join(homedir(), "Library", "Application Support")
    : process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return KNOWN.flatMap(({ id, name, apps, programs, folders: [mac, other], onlyYours }) => {
    const program = isMac
      ? ["/Applications", join(homedir(), "Applications")]
          .flatMap((folder) => apps.map((app) => join(folder, `${app}.app/Contents/MacOS/${app}`)))
          .find((file) => existsSync(file))
      : programs
          .map((one) => (one.startsWith("/") ? existsSync(one) && one : find(one)))
          .find((one) => one && !isSnap(one));
    return program ? [{ id, name, program, folder: join(kept, isMac ? mac : other), onlyYours }] : [];
  });
}

/** One of Snap may not read or write in a hidden folder of the person's, as Veynode's is. */
function isSnap(program: string): boolean {
  const real = realpathSync(program);
  // Ubuntu's `chromium-browser` is a few lines that start the one of Snap.
  return /^\/snap\/|\/snap$/.test(real) || (Bun.file(real).size < 10_000 && real.endsWith("chromium-browser"));
}
