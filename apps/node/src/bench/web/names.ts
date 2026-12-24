import type { BrowserEvent, BrowserLink, Fields } from "./cdp";

/** All that a site can ask a browser about itself. */
const AGENT_DATA = `navigator.userAgentData.getHighEntropyValues(
  ["architecture", "bitness", "formFactors", "fullVersionList", "model", "platformVersion", "wow64"])`;

/**
 * What a browser without a window calls itself. By itself it says that it has none, and some sites turn that away. Each
 * page waits as it begins until it has its name, and so do the small windows it opens and the frames of other sites in it.
 */
export class Names {
  readonly #process: BrowserLink;
  /** The browser's own name, without that. */
  readonly #plain: Fields;
  /** The name of each page, by its session. */
  readonly #given = new Map<string, Fields>();
  /** The sessions of frames, each with that of its page. */
  readonly #pageOf = new Map<string, string>();
  /** The sessions in which new pages got their names, by the page, until that is taken over. */
  readonly #first = new Map<string, string>();

  constructor(process: BrowserLink, plain: Fields) {
    this.#process = process;
    this.#plain = plain;
  }

  /** From now on each new page waits for its name. */
  async begin(): Promise<void> {
    await this.#process.send("Target.setAutoAttach", waiting("page"));
  }

  /** The session that a new page has already: a second one would have a name of its own for it. */
  take(targetId: string): string | undefined {
    const sessionId = this.#first.get(targetId);
    this.#first.delete(targetId);
    return sessionId;
  }

  /** Names a page and the frames in it. With an empty name it has the browser's own. */
  async give(sessionId: string, name: Fields = {}): Promise<Fields> {
    const given = name.userAgent ? name : this.#plain;
    const isNew = !this.#given.has(sessionId);
    this.#given.set(sessionId, given);
    for (const [frame, page] of this.#pageOf) if (page === sessionId) this.#tell(frame, given);
    // The frames that it gets, and those that it has.
    if (isNew) this.#run("Target.setAutoAttach", waiting("iframe"), sessionId);
    return await this.#process.send("Emulation.setUserAgentOverride", given, sessionId);
  }

  /** Whether this was only for the names. */
  hear({ method, params, sessionId: from }: BrowserEvent): boolean {
    const sessionId = params.sessionId as string;
    if (method === "Target.detachedFromTarget") this.#forget(sessionId);
    if (method !== "Target.attachedToTarget") return false;
    if (from === undefined) {
      // One that somebody here has asked for.
      if (!params.waitingForDebugger) return false;
      this.#first.set((params.targetInfo as { targetId: string }).targetId, sessionId);
      this.give(sessionId).catch(() => {});
    } else {
      const page = this.#pageOf.get(from) ?? from;
      const given = this.#given.get(page);
      // An agent has asked for it, in a session of its own.
      if (!given) return false;
      this.#pageOf.set(sessionId, page);
      this.#tell(sessionId, given);
      this.#run("Target.setAutoAttach", waiting("iframe"), sessionId);
    }
    this.#run("Runtime.runIfWaitingForDebugger", {}, sessionId);
    return true;
  }

  #tell(sessionId: string, name: Fields): void {
    this.#run("Emulation.setUserAgentOverride", name, sessionId);
  }

  /** It may have ended meanwhile. */
  #run(method: string, params: Fields, sessionId: string): void {
    this.#process.send(method, params, sessionId).catch(() => {});
  }

  #forget(sessionId: string): void {
    this.#given.delete(sessionId);
    this.#pageOf.delete(sessionId);
    for (const [frame, page] of this.#pageOf) if (page === sessionId) this.#pageOf.delete(frame);
    for (const [targetId, first] of this.#first) if (first === sessionId) this.#first.delete(targetId);
  }
}

const waiting = (type: "page" | "iframe"): Fields => ({
  autoAttach: true,
  waitForDebuggerOnStart: true,
  flatten: true,
  filter: [{ type }],
});

/** What a browser says of itself, without that it has no window. The rest stays as it is. `targetId`: an empty page. */
export async function plainName(process: BrowserLink, targetId: string): Promise<Fields | undefined> {
  const { userAgent } = await process.send("Browser.getVersion");
  const { sessionId } = (await process.send("Target.attachToTarget", { targetId, flatten: true })) as {
    sessionId: string;
  };
  // An empty page is not told the rest. Without that a site would see none of it, which no browser does.
  await process.send("Page.navigate", { url: "chrome://version" }, sessionId);
  const read = { expression: AGENT_DATA, awaitPromise: true, returnByValue: true };
  const { result } = (await process.send("Runtime.evaluate", read, sessionId)) as { result: { value?: Fields } };
  const userAgentMetadata = result.value;
  return userAgentMetadata && { userAgent: String(userAgent).replace("Headless", ""), userAgentMetadata };
}
