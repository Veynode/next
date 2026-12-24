import { type Debugger, WebContentsView } from "electron";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { browsing } from "./browsing";

/** As the DevTools have it, with more that is only passed on. */
export type Cookie = {
  name: string;
  domain: string;
  path: string;
  httpOnly: boolean;
  session: boolean;
  partitionKey?: object;
};

/** One sign-in is several cookies, which come one after another. */
const SOON_MS = 500;

/** Of a page that nobody sees and that goes nowhere: only the DevTools say which site a cookie is kept apart for. */
let tools: Debugger | undefined;
let page: WebContentsView | undefined;

export async function ask(method: string, params: object = {}): Promise<object> {
  page ??= new WebContentsView({ webPreferences: { session: browsing() } });
  tools ??= page.webContents.debugger;
  if (!tools.isAttached()) tools.attach("1.3");
  return (await tools.sendCommand(method, params)) as object;
}

export const cookiesOf = async (): Promise<Cookie[]> =>
  ((await ask("Network.getAllCookies")) as { cookies: Cookie[] }).cookies;

/** Beside the other cookies, so it goes with them. */
const file = () => join(browsing().storagePath!, "session-cookies.json");

/**
 * Many sites keep a sign-in only until the browser ends. Here that is soon after nobody looks at a page any more, and
 * the person would have to sign in each time: so those cookies come back, as in a browser that opens its last tabs.
 */
export async function bringSignIns(): Promise<void> {
  let kept: Cookie[] = [];
  try {
    kept = JSON.parse(readFileSync(file(), "utf8")) as Cookie[];
  } catch {
    // There are none yet.
  }
  // One that this browser does not take keeps none of the others away.
  await Promise.allSettled(kept.map((cookie) => ask("Network.setCookie", cookie)));
  let soon: NodeJS.Timeout | undefined;
  browsing().cookies.on("changed", (_event, { session }) => {
    if (!session) return;
    clearTimeout(soon);
    soon = setTimeout(() => void keepSignIns().catch(console.error), SOON_MS);
  });
}

export async function keepSignIns(): Promise<void> {
  const kept = (await cookiesOf())
    .filter(({ session }) => session)
    .map((cookie) => ({ ...cookie, expires: undefined }));
  const written = `${file()}.new`;
  writeFileSync(written, JSON.stringify(kept), { mode: 0o600 });
  renameSync(written, file());
}
