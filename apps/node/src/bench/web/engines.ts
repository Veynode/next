import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { find } from "../../programs";

/** `apps`: the bundles on a Mac. `programs`: elsewhere, by name or by place. */
type Known = { id: string; name: string; apps: string[]; programs: string[] };
export type FoundBrowser = { id: string; name: string; program: string };

/** Those that speak the DevTools protocol without a window, the most usual first. */
const KNOWN: Known[] = [
  {
    ...{ id: "chrome", name: "Chrome", apps: ["Google Chrome"] },
    programs: ["google-chrome-stable", "google-chrome", "/opt/google/chrome/chrome"],
  },
  { id: "edge", name: "Edge", apps: ["Microsoft Edge"], programs: ["microsoft-edge-stable", "microsoft-edge"] },
  { id: "brave", name: "Brave", apps: ["Brave Browser"], programs: ["brave-browser", "brave"] },
  { id: "chromium", name: "Chromium", apps: ["Chromium"], programs: ["chromium", "chromium-browser"] },
  { id: "chrome-beta", name: "Chrome Beta", apps: ["Google Chrome Beta"], programs: ["google-chrome-beta"] },
  { id: "chrome-dev", name: "Chrome Dev", apps: ["Google Chrome Dev"], programs: ["google-chrome-unstable"] },
  { id: "chrome-canary", name: "Chrome Canary", apps: ["Google Chrome Canary"], programs: ["google-chrome-canary"] },
];

/** The browsers the person has installed that can show a page to Veynode. */
export function foundBrowsers(): FoundBrowser[] {
  return KNOWN.flatMap(({ id, name, apps, programs }) => {
    const program =
      process.platform === "darwin"
        ? ["/Applications", join(homedir(), "Applications")]
            .flatMap((folder) => apps.map((app) => join(folder, `${app}.app/Contents/MacOS/${app}`)))
            .find((file) => existsSync(file))
        : programs
            .map((one) => (one.startsWith("/") ? existsSync(one) && one : find(one)))
            .find((one) => one && !isSnap(one));
    return program ? [{ id, name, program }] : [];
  });
}

/** One of Snap may not read or write in a hidden folder of the person's, as Veynode's is. */
function isSnap(program: string): boolean {
  const real = realpathSync(program);
  // Ubuntu's `chromium-browser` is a few lines that start the one of Snap.
  return /^\/snap\/|\/snap$/.test(real) || (Bun.file(real).size < 10_000 && real.endsWith("chromium-browser"));
}
