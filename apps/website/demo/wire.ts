/** What it needs of the app's `WebStore`. */
type Web = {
  open: (
    sessionId: string,
    tabId: string,
    here: undefined,
    viewer: Omit<Heard, "event" | "picture"> & { hear: () => void },
  ) => { opened: Promise<{ engine: string; isYours: boolean }>; close: () => void };
};
export type Wire = { send: <T = object>(method: string, params?: object) => Promise<T>; close: () => void };
type Heard = {
  event: (method: string, params: object) => void;
  picture: (kind: number, bytes: Uint8Array) => void;
  closed: (taken: boolean, why?: string) => void;
  gone: () => void;
  moved: (sessionId: string) => void;
};
export type Opened = { wire: Wire; engine: string; isYours: boolean };

/** The website's copy only: the page is a frame in this one, and what is asked of it in DevTools' terms is answered here. */
export async function openThere(web: Web, sessionId: string, tabId: string, on: Heard): Promise<Opened> {
  const channel = web.open(sessionId, tabId, undefined, {
    hear: () => {},
    closed: on.closed,
    gone: on.gone,
    moved: on.moved,
  });
  const { engine, isYours } = await channel.opened;
  const seen = () => (window as any).__page as HTMLIFrameElement | undefined;
  const win = () => seen()?.contentWindow as any;
  const objects = new Map<string, any>();
  const keep = (value: any) => {
    const objectId = String(objects.size + 1);
    objects.set(objectId, value);
    return objectId;
  };
  const said = (value: any) => ({ result: { type: typeof value, value } });
  const url = "http://localhost:4173/";
  const answers: Record<string, (p: any) => any> = {
    "Page.getFrameTree": () => ({ frameTree: { frame: { id: "f", loaderId: "1", url } } }),
    "Page.getNavigationHistory": () => ({ currentIndex: 0, entries: [{ id: 1, url, title: "Tidebook" }] }),
    "Page.navigate": ({ url }) =>
      /localhost|127\.0\.0\.1/.test(url) ? {} : { errorText: "This example has only Tidebook in it" },
    "Page.reload": () => void win()?.location.reload(),
    "Page.getLayoutMetrics": () => ({
      cssVisualViewport: {
        offsetX: 0,
        offsetY: 0,
        pageX: 0,
        pageY: 0,
        clientWidth: seen()?.clientWidth ?? 0,
        scale: 1,
      },
    }),
    "Runtime.evaluate": async ({ expression }) => {
      if (expression === "navigator.userAgent") return said(navigator.userAgent);
      if (expression === "document.readyState") return said("complete");
      try {
        return said(await win().eval(expression));
      } catch (error) {
        return { ...said(String(error)), exceptionDetails: {} };
      }
    },
    "DOM.getNodeForLocation": ({ x, y }) => ({
      backendNodeId: keep(win().document.elementFromPoint(x, y) ?? win().document.body),
    }),
    "DOM.resolveNode": ({ backendNodeId }) => ({ object: { objectId: backendNodeId } }),
    "DOM.getContentQuads": ({ objectId }) => {
      const { left, top, right, bottom } = objects.get(objectId).getBoundingClientRect();
      return { quads: [[left, top, right, top, right, bottom, left, bottom]] };
    },
    "Runtime.callFunctionOn": async ({ objectId, functionDeclaration, returnByValue }) => {
      const value = await win().eval(`(${functionDeclaration})`).call(objects.get(objectId));
      return returnByValue || value === undefined || value === null
        ? said(value)
        : { result: { objectId: keep(value) } };
    },
  };
  return {
    engine,
    isYours,
    wire: {
      send: async (method, params = {}) => (await answers[method]?.(params)) ?? {},
      close: () => channel.close(),
    },
  };
}
export const openHere = (): never => {
  throw new Error("Not here");
};
