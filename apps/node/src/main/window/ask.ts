import type { WebContents } from "electron";

type History = { currentIndex: number; entries: { transitionType: string }[] };

/** Asks a page for something. `Page.reload` would get all of the window anew that a webview is in. */
export async function ask(page: WebContents, method: string, params: object, sessionId?: string): Promise<object> {
  const { debugger: tools } = page;
  if (method !== "Page.reload" || page.getType() !== "webview")
    return (await tools.sendCommand(method, params, sessionId)) as object;
  const { currentIndex, entries } = (await tools.sendCommand("Page.getNavigationHistory")) as History;
  // Electron does nothing then, for a browser would ask first whether it is to send that again: it gets the address.
  if (entries[currentIndex]?.transitionType === "form_submit") void page.loadURL(page.getURL()).catch(() => {});
  else if ("ignoreCache" in params && params.ignoreCache === true) page.reloadIgnoringCache();
  else page.reload();
  return {};
}
