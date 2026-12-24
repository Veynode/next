import { expect, test } from "bun:test";

import { BrowserLink, type Fields } from "./cdp";
import { Names } from "./names";

/** Answers all at once, and keeps what it was told of names and of who waits. */
class Browser extends BrowserLink {
  said: string[] = [];
  protected put(text: string): void {
    const { id, method, params, sessionId } = JSON.parse(text) as Record<"id" | "method" | "sessionId", string> & {
      params: Fields;
    };
    if (method === "Emulation.setUserAgentOverride") this.said.push(`${sessionId} is ${String(params.userAgent)}`);
    if (method === "Runtime.runIfWaitingForDebugger") this.said.push(`${sessionId} goes on`);
    this.take(JSON.stringify({ id, result: {} }));
  }
  async end(): Promise<void> {}
}

test("windows and frames have their name before they go on, and a frame has that of its page", async () => {
  const browser = new Browser(() => {});
  const names = new Names(browser, { userAgent: "Chrome", userAgentMetadata: { brands: [], fullVersionList: [] } });
  const comes = (sessionId: string, within?: string) => {
    const params = { sessionId, targetInfo: { targetId: `target of ${sessionId}` }, waitingForDebugger: true };
    return names.hear({ method: "Target.attachedToTarget", params, sessionId: within });
  };
  comes("window");
  expect(names.take("target of window")).toBe("window");
  await names.give("window", { userAgent: "Phone" });
  comes("frame", "window");
  comes("inner", "frame");
  expect(browser.said.splice(0)).toEqual([
    ...["window is Chrome", "window goes on", "window is Phone"],
    ...["frame is Phone", "frame goes on", "inner is Phone", "inner goes on"],
  ]);
  await names.give("window", { userAgent: "" });
  expect(browser.said).toEqual(["frame is Chrome", "inner is Chrome", "window is Chrome"]);
  // An agent's own session of the page is its own matter.
  expect(comes("its frame", "of an agent")).toBe(false);
});
