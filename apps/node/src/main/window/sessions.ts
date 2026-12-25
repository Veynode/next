import type { WebContents } from "electron";

import { ask } from "./ask";
import { actIn } from "./hand";
import type { Command, Pipe } from "./pipe";
import { goOnFor } from "./seen";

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
      // A frame that runs by itself has a session within this one.
      const { sessionId: child } = params as { sessionId?: string };
      if (sessionId && child && method === "Target.attachedToTarget") this.#pages.set(child, page);
      if (child && method === "Target.detachedFromTarget") this.#pages.delete(child);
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
    const page = this.of(sessionId);
    if (page.getType() !== "webview") return await ask(page, method, params, sessionId);
    const does = method.startsWith("Input.") ? actIn : ask;
    return await goOnFor(() => does(page, method, params, sessionId), page);
  }
}
