import type { WebAllow, WebDevice, WebWants } from "@veynode/protocol";
import { type MediaAccessPermissionRequest, systemPreferences, type WebContents } from "electron";

/** Has who sees the page asked, if somebody can be. */
type Show = (page: WebContents, wants: WebWants) => boolean;
type Kind = "audio" | "video";

const NAMES: Record<Kind, WebDevice> = { audio: "microphone", video: "camera" };
const waiting = new Map<number, (said: WebAllow) => Promise<{ refused?: WebDevice }>>();
const shows: Show[] = [];
let count = 0;

export const showsWants = (show: Show): void => void shows.push(show);

/** What the person has said to the sites in a page, by the site and the device, until the page is another one. */
const said = new WeakMap<WebContents, Map<string, boolean>>();
function saidIn(page: WebContents): Map<string, boolean> {
  const known = said.get(page);
  if (known) return known;
  const fresh = new Map<string, boolean>();
  said.set(page, fresh);
  page.on("did-navigate", () => fresh.clear());
  return fresh;
}
const originOf = (url: string | undefined) => (url && URL.canParse(url) ? new URL(url).origin : "");

/**
 * A page wants to hear or to see the person: that is asked in the app. Not for a frame of another site: the address would
 * not say that it listens, and a page could take one along that the person has allowed elsewhere.
 */
export function askForDevices(
  page: WebContents,
  { mediaTypes = [], securityOrigin, isMainFrame }: MediaAccessPermissionRequest,
  answer: (allowed: boolean) => void,
): void {
  const id = ++count;
  const site = originOf(securityOrigin);
  if (
    mediaTypes.length === 0 ||
    (!isMainFrame && site !== page.mainFrame.origin) ||
    mediaTypes.some((kind) => saidIn(page).get(`${site} ${kind}`) === false) ||
    !shows.some((show) => show(page, { id, site, devices: mediaTypes.map((kind) => NAMES[kind]) }))
  )
    return answer(false);
  waiting.set(id, async ({ allowed, lasts }) => {
    let refused: WebDevice | undefined;
    if (allowed) for (const kind of mediaTypes) if (!refused && !(await systemLets(kind))) refused = NAMES[kind];
    const about = refused ? [] : mediaTypes.filter((kind) => lasts.includes(NAMES[kind]));
    for (const kind of about) saidIn(page).set(`${site} ${kind}`, allowed);
    answer(allowed && !refused);
    return refused ? { refused } : {};
  });
  page.once("destroyed", () => waiting.delete(id));
}

export async function answerWants(given: WebAllow): Promise<object> {
  const answer = waiting.get(given.id);
  waiting.delete(given.id);
  return (await answer?.(given)) ?? {};
}

type Checked = { mediaType?: "video" | "audio" | "unknown"; securityOrigin?: string; embeddingOrigin?: string };
/**
 * Whether a page may, asked without a question to the person. Electron knows only yes and no. To one that asks how it
 * stands a no is final, and it would never ask the person: before they have said something it hears a yes.
 */
export function mayUse(page: WebContents | null, { mediaType, securityOrigin, embeddingOrigin }: Checked): boolean {
  if (!page || (mediaType !== "audio" && mediaType !== "video")) return false;
  const answered = saidIn(page).get(`${originOf(securityOrigin ?? embeddingOrigin)} ${mediaType}`);
  // With `securityOrigin` it wants to know what the devices are called.
  return securityOrigin === undefined ? answered !== false : answered === true;
}

/** macOS asks the person too, once, and for the whole app. */
export async function systemLets(kind: Kind): Promise<boolean> {
  return (
    process.platform !== "darwin" ||
    (await systemPreferences.askForMediaAccess(kind === "audio" ? "microphone" : "camera"))
  );
}
