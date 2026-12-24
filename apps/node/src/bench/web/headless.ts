import type { BrowserLink, Fields } from "./cdp";

type Brand = { brand: string; version: string };
/** For `Emulation.setUserAgentOverride`. */
export type Agent = { userAgent: string; userAgentMetadata: Fields & { brands: Brand[]; fullVersionList: Brand[] } };

/** What only a page of a safe address is told. This one is in each browser, and asks nobody for anything. */
const SAFE_PAGE = "chrome://version";
const ASKED = ["fullVersionList", "platformVersion", "architecture", "bitness", "model", "wow64"];
const READY_MS = 3000;
const LOOK_MS = 20;

/**
 * What an installed browser says of itself when it has a window. Without one it says that it has none, and many sites
 * turn that away, though somebody looks at the page here. Undefined where it does not say enough.
 */
export async function agentOf(process: BrowserLink, id: string): Promise<Agent | undefined> {
  const { userAgent } = (await process.send("Browser.getVersion")) as { userAgent: string };
  const { targetId } = await process.send("Target.createTarget", { url: SAFE_PAGE });
  try {
    const { sessionId } = await process.send("Target.attachToTarget", { targetId, flatten: true });
    const expression = `navigator.userAgentData?.getHighEntropyValues(${JSON.stringify(ASKED)})`;
    const wanted = { expression, awaitPromise: true, returnByValue: true };
    for (const until = Date.now() + READY_MS; Date.now() < until; await Bun.sleep(LOOK_MS)) {
      // Before the page is there it is an empty one, which is not told.
      const said = await process.send("Runtime.evaluate", wanted, sessionId as string).catch(() => undefined);
      const { value } = (said?.result ?? {}) as { value?: Agent["userAgentMetadata"] };
      if (value) return withWindow({ userAgent, userAgentMetadata: value }, id);
    }
    return undefined;
  } finally {
    await process.send("Target.closeTarget", { targetId });
  }
}

export function withWindow({ userAgent, userAgentMetadata }: Agent, id: string): Agent {
  /** Chromium has no name but that, which is in the list by itself. */
  const names: Record<string, string | undefined> = {
    HeadlessChrome: id.startsWith("chrome") ? "Google Chrome" : undefined,
    HeadlessEdg: "Microsoft Edge",
  };
  const named = (brands: Brand[]) =>
    brands.flatMap(({ brand, version }) => {
      const name = brand in names ? names[brand] : brand;
      return name === undefined ? [] : [{ brand: name, version }];
    });
  return {
    userAgent: userAgent.replaceAll(/Headless(?=[A-Z])/g, ""),
    userAgentMetadata: {
      ...userAgentMetadata,
      brands: named(userAgentMetadata.brands),
      fullVersionList: named(userAgentMetadata.fullVersionList),
    },
  };
}

/** What a page is told to say. `wanted`: as it is asked for, where an empty one is the browser's own. */
export function agentFor(agent: Agent | undefined, wanted: Fields): Fields {
  if (!agent) return wanted;
  if (!wanted.userAgent) return agent;
  const { brands, fullVersionList } = agent.userAgentMetadata;
  return { ...wanted, userAgentMetadata: { brands, fullVersionList, ...(wanted.userAgentMetadata as Fields) } };
}
