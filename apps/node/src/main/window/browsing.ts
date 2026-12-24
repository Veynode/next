import { isLocalAddress } from "@veynode/protocol";
import { app, type Session, session, type WebContents } from "electron";

import { plainAgent, wordsOf } from "./browser-words";
import { askForDevices, mayUse } from "./devices";

/** The folder with the files of this program: see scripts/build-window.ts. */
export const HERE = app.commandLine.getSwitchValue("veynode");
/** Where the pages of the tabs keep what they have, in this window and for those who watch from elsewhere. */
export const PARTITION = "persist:browser";
/** What a page may do without a question. Nobody could be asked who watches from elsewhere. */
const ALLOWED = new Set(["fullscreen", "pointerLock", "clipboard-sanitized-write"]);

/** What Electron says by itself: the names of the app and of Electron too. */
const HONEST = app.userAgentFallback;
/** Some sites turn away what does not look like a browser. */
app.userAgentFallback = plainAgent(app.userAgentFallback);

let prepared: Session | undefined;

/** The session of the pages. Electron would allow them everything. */
export function browsing(): Session {
  if (prepared) return prepared;
  prepared = session.fromPartition(PARTITION);
  // By itself it would send the first only, and its pages read them all.
  const languages = new Set([app.getLocale(), ...app.getPreferredSystemLanguages()].filter((one) => one !== ""));
  prepared.setUserAgent(app.userAgentFallback, [...languages].join(","));
  prepared.setPermissionRequestHandler((page, permission, answer, about) => {
    if (permission === "media") askForDevices(page, about, answer);
    else answer(ALLOWED.has(permission));
  });
  prepared.setPermissionCheckHandler((page, permission, _origin, about) =>
    permission === "media" ? mayUse(page, about) : ALLOWED.has(permission),
  );
  // A dev server often has a certificate that it made itself.
  app.on("certificate-error", (event, _page, url, _error, _certificate, answer) => {
    if (!isLocalAddress(url)) return answer(false);
    event.preventDefault();
    answer(true);
  });
  // It says who the person is. Electron would send the first there is without a question.
  app.on("select-client-certificate", (event, _page, _url, _certificates, answer) => {
    event.preventDefault();
    answer();
  });
  // A page from the web has no business with what runs on this computer or beside it. Browsers ask the person about that,
  // and Electron leaves it open.
  prepared.webRequest.onBeforeRequest(({ url, resourceType, initiatorOrigin, frame }, answer) => {
    // Electron lets a page from the disk read every other file, and what any site answers. No browser does.
    if (url.startsWith("file:")) return answer({ cancel: true });
    // A frame that is kept apart says nothing of itself: it is what it stands in.
    const from = initiatorOrigin === "null" ? (frame?.top?.url ?? "") : initiatorOrigin;
    if (resourceType === "mainFrame" || from === undefined || isNear(from)) answer({});
    // A dev server can have a name of its own, which leads here: what that asks is its own business.
    else void leadsNear(url).then(async (isSo) => answer({ cancel: isSo && !(await leadsNear(from)) }));
  });
  prepared.webRequest.onBeforeSendHeaders(({ url, resourceType, requestHeaders }, answer) => {
    const agent = requestHeaders["User-Agent"] ?? "";
    // Google's sign-in is the other way round: it turns away what says that it is Chrome and is not.
    if (url.startsWith("https://accounts.google.com/")) {
      // As a phone the page says more of itself, which would not go with this.
      const isPhone = agent !== app.userAgentFallback;
      const kept = Object.entries(requestHeaders).filter(([name]) => !isPhone || !/^sec-ch-ua/i.test(name));
      return answer({ requestHeaders: { ...Object.fromEntries(kept), "User-Agent": HONEST } });
    }
    // Browsers say it only where nobody on the way can read it, and not as a line opens.
    if (resourceType === "webSocket" || !(url.startsWith("https:") || isLocalAddress(url))) return answer({});
    answer({ requestHeaders: { ...wordsOf(agent, process.platform), ...requestHeaders } });
  });
  return prepared;
}

async function leadsNear(url: string): Promise<boolean> {
  // With TLS what answers here cannot show that it is the name it is asked by.
  if (isNear(url) || !/^(http|ws):/.test(url)) return isNear(url);
  try {
    const { endpoints } = await browsing().resolveHost(new URL(url).hostname);
    return endpoints.some(({ address }) => isNear(`http://${address.includes(":") ? `[${address}]` : address}`));
  } catch {
    return false;
  }
}

/**
 * What a page asks with `alert` and `confirm` is asked in the app, wherever that is, which answers in the DevTools
 * protocol. Electron would open a window of its own for it on this computer.
 */
export const askInApp = (page: WebContents): void => void page.removeAllListeners("-run-dialog");

/** On this computer, or in the network it is in. */
function isNear(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { hostname } = new URL(url);
  const [first = 0, second = 0] = hostname.split(".").map(Number);
  const isAddress = /^\d+(\.\d+){3}$/.test(hostname);
  if (!isAddress) return isLocalAddress(url) || /\.(local|internal|test)$|^\[(::|f[cd]|fe[89ab])/.test(hostname);
  if ([0, 10, 127].includes(first)) return true;
  return first === 192 ? second === 168 : first === 172 ? second >= 16 && second < 32 : first === 169 && second === 254;
}

export async function forget(): Promise<void> {
  await browsing().clearData();
  await browsing().clearAuthCache();
}
