import { isOfSite } from "@veynode/protocol";
import { app, webContents } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { browsing } from "./browsing";
import { ask, type Cookie, cookiesOf } from "./kept";
import { sitesWith } from "./site-names";

/** The oldest go first. */
const MOST = 1000;

/** What was open in a tab, by origin: of a cookie nobody knows whether the person has ever seen the site it is of. */
let opened: string[] | undefined;

const file = () => join(browsing().storagePath!, "sites.json");

function known(): string[] {
  if (opened) return opened;
  try {
    opened = JSON.parse(readFileSync(file(), "utf8")) as string[];
  } catch {
    opened = [];
  }
  return opened;
}
function keep(origins: string[]): void {
  opened = origins.slice(-MOST);
  writeFileSync(file(), JSON.stringify(opened), { mode: 0o600 });
}

app.on("web-contents-created", (_event, page) => {
  page.on("did-navigate", (_event, url) => {
    if (page.session !== browsing() || !/^https?:/.test(url)) return;
    const { origin } = new URL(url);
    if (!known().includes(origin)) keep([...known(), origin]);
  });
});

const hostOf = (url: string) => new URL(url).hostname;

/** Those that may know who the person is. */
export async function sites(): Promise<string[]> {
  return sitesWith(known().map(hostOf), await cookiesOf());
}

/** Forgets what a site has kept here. What is open of it is loaded again, and then shows that too. */
export async function signOut(site: string): Promise<void> {
  const isIts = ({ domain }: Cookie) => isOfSite(domain.replace(/^\./, ""), site);
  const forget = ({ name, domain, path, partitionKey }: Cookie) =>
    ask("Network.deleteCookies", { name, domain, path, ...(partitionKey !== undefined && { partitionKey }) });
  await Promise.all((await cookiesOf()).filter(isIts).map(forget));
  const origins = known().filter((origin) => isOfSite(hostOf(origin), site));
  // Not its cookies: with them Electron takes those of every site that is the same one to Chromium.
  const dataTypes = ["backgroundFetch", "cache", "fileSystems", "indexedDB", "localStorage", "serviceWorkers"] as const;
  if (origins.length > 0) await browsing().clearData({ origins, dataTypes: [...dataTypes] });
  keep(known().filter((origin) => !origins.includes(origin)));
  for (const page of webContents.getAllWebContents())
    if (page.session === browsing() && origins.includes(URL.parse(page.getURL())?.origin ?? "")) page.reload();
}

export const forgetSites = (): void => keep([]);
