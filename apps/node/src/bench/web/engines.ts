import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { find, isWindows } from "../../programs";

/**
 * `apps`: the bundles on a Mac. `programs`: on Linux, by name or by place. `folders`: where it keeps what is the
 * person's, on a Mac and on Linux. On Windows both are in WINDOWS. `onlyYours`: see `WebEngines`.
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

/**
 * On Windows: the folder of a browser, below that for programs, and below the person's own where what is theirs is
 * beside it. `exe`: where it is not `chrome.exe`. Opera is at another place than the others, and Arc is an app of the
 * Store, which nobody else may start.
 */
const WINDOWS: Partial<Record<string, { at: string; exe?: string }>> = {
  chrome: { at: "Google/Chrome" },
  edge: { at: "Microsoft/Edge", exe: "msedge.exe" },
  brave: { at: "BraveSoftware/Brave-Browser", exe: "brave.exe" },
  chromium: { at: "Chromium" },
  "chrome-beta": { at: "Google/Chrome Beta" },
  "chrome-dev": { at: "Google/Chrome Dev" },
  "chrome-canary": { at: "Google/Chrome SxS" },
  vivaldi: { at: "Vivaldi", exe: "vivaldi.exe" },
};

function foundOnWindows(): FoundBrowser[] {
  const { ProgramFiles, LOCALAPPDATA = join(homedir(), "AppData", "Local") } = process.env;
  const places = [ProgramFiles, process.env["ProgramFiles(x86)"], LOCALAPPDATA].filter((one) => one !== undefined);
  return KNOWN.flatMap(({ id, name, onlyYours }) => {
    const known = WINDOWS[id];
    if (!known) return [];
    const { at, exe = "chrome.exe" } = known;
    const program = places.map((place) => join(place, at, "Application", exe)).find((file) => existsSync(file));
    return program ? [{ id, name, program, folder: join(LOCALAPPDATA, at, "User Data"), onlyYours }] : [];
  });
}

/** The browsers the person has installed that can show a page to Veynode. */
export function foundBrowsers(): FoundBrowser[] {
  if (isWindows) return foundOnWindows();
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
