import type { WebContents } from "electron";

import type { Command, Pipe } from "./pipe";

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

/**
 * The sessions in the DevTools protocol that the node has with the pages. As in any other browser, who watches a page
 * and an agent that looks at it each have their own. Electron has one for a page, and these are within it.
 */
export class Sessions {
  readonly #pipe: Pipe;
  readonly #pages = new Map<string, WebContents>();
  readonly #heard = new WeakSet<WebContents>();

  constructor(pipe: Pipe) {
    this.#pipe = pipe;
  }

  async attach(page: WebContents): Promise<string> {
    const { debugger: tools } = page;
    if (!tools.isAttached()) tools.attach("1.3");
    if (!this.#heard.has(page)) this.#hear(page);
    const { targetInfo } = (await tools.sendCommand("Target.getTargetInfo")) as { targetInfo: { targetId: string } };
    const wanted = { targetId: targetInfo.targetId, flatten: true };
    const { sessionId } = (await tools.sendCommand("Target.attachToTarget", wanted)) as { sessionId: string };
    this.#pages.set(sessionId, page);
    return sessionId;
  }

  #hear(page: WebContents): void {
    this.#heard.add(page);
    page.debugger.on("message", (_event, method, params: object, sessionId) => {
      // Electron's own has an empty id.
      if (sessionId) this.#pipe.tell(method, params, sessionId);
    });
    page.once("destroyed", () => {
      for (const [sessionId, one] of this.#pages) if (one === page) this.#pages.delete(sessionId);
    });
  }

  async detach(sessionId: string): Promise<void> {
    const page = this.of(sessionId);
    this.#pages.delete(sessionId);
    await page.debugger.sendCommand("Target.detachFromTarget", { sessionId });
  }

  of(sessionId: string | undefined): WebContents {
    const page = sessionId === undefined ? undefined : this.#pages.get(sessionId);
    if (!page) throw new Error("There is no such page");
    return page;
  }

  async send({ method, params, sessionId }: Command): Promise<object> {
    return await ask(this.of(sessionId), method, params, sessionId);
  }
}
