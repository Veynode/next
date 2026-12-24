import { beforeEach, expect, test } from "bun:test";

import type { BrowserProcess, Fields } from "./cdp";
import { Look } from "./look";

const URL = "http://localhost:5173/";
const FRAME = "http://localhost:5174/";
const mayTell = (url: string) => !url.startsWith(FRAME);
const text = (said: string) => ({
  nodeId: said,
  parentId: "0",
  ignored: false,
  role: { value: "StaticText" },
  name: { value: said },
});
const nodes = (...inside: object[]) => [
  {
    nodeId: "0",
    ignored: false,
    role: { value: "RootWebArea" },
    childIds: inside.map((one) => (one as { nodeId: string }).nodeId),
  },
  ...inside,
];

/** The page, and the frame in it: another `document` is another page. */
let url: string;
let frame: { url: string; document: string };
let history: { url: string; transitionType: string }[];
let sent: string[];
/** What the browser does when it is asked for something, before it answers. */
let on: Record<string, () => void>;
let look: Look;

const answers: Record<string, (params: Fields) => Fields> = {
  "Page.getFrameTree": () => ({
    frameTree: {
      frame: { id: "main", url, loaderId: "page" },
      childFrames: [{ frame: { id: "inner", url: frame.url, loaderId: frame.document } }],
    },
  }),
  "Target.getTargetInfo": () => ({ targetInfo: { targetId: "t" } }),
  "Target.getTargets": () => ({ targetInfos: [] }),
  "DOM.getFrameOwner": () => ({ backendNodeId: 7 }),
  "Accessibility.getFullAXTree": ({ frameId }) => ({
    nodes: frameId
      ? nodes(text(frame.url === FRAME ? "Theirs" : "Ours"))
      : nodes({ nodeId: "1", parentId: "0", ignored: false, role: { value: "Iframe" }, backendDOMNodeId: 7 }),
  }),
  "Page.createIsolatedWorld": () => ({ executionContextId: 9 }),
  "Runtime.evaluate": () => ({ result: { value: 0 } }),
  "Page.getNavigationHistory": () => ({ currentIndex: history.length - 1, entries: history }),
  "Page.navigate": () => ({ loaderId: "next" }),
};
const hear = (method: string, params: Fields) => look.hear({ method, params, sessionId: "s" });

beforeEach(async () => {
  [url, frame, history, sent, on] = [URL, { url: `${URL}inner`, document: "f1" }, [], [], {}];
  const send = (method: string, params: Fields = {}) => {
    sent.push([method, params.url].filter(Boolean).join(" "));
    on[method]?.();
    return Promise.resolve(answers[method]?.(params) ?? {});
  };
  look = new Look({ send } as unknown as BrowserProcess, "s", () => undefined);
  await look.begin(URL);
});

test("a frame that becomes another page while it is read is not told", async () => {
  expect(await look.text(mayTell)).toEqual(["frame (/inner)", "  Ours"]);
  on["Accessibility.getFullAXTree"] = () => {
    // The second one is asked for the frame.
    on["Accessibility.getFullAXTree"] = () => void (frame = { url: FRAME, document: "f2" });
  };
  expect((await look.text(mayTell)).join()).not.toContain("Theirs");
});

test("a picture is taken again when a frame has changed meanwhile", async () => {
  let count = 0;
  const does = () => {
    if (count++ === 0) hear("Page.frameNavigated", { frame: { id: "inner", parentId: "main", loaderId: "f2" } });
    return Promise.resolve(count);
  };
  expect(await look.still(does)).toBe(2);
});

test("the console is the page's own, with the same said once, and without what frames of another site say", async () => {
  frame = { url: FRAME, document: "f1" };
  const context = (id: number, frameId: string, origin: string) =>
    hear("Runtime.executionContextCreated", { context: { id, origin, auxData: { frameId } } });
  const log = (value: string, executionContextId: number, url = `${URL}a.js`) =>
    hear("Runtime.consoleAPICalled", {
      ...{ type: "log", args: [{ type: "string", value }], executionContextId, timestamp: 1 },
      stackTrace: { callFrames: [{ url, lineNumber: 0 }] },
    });
  const failed = (url: string) => hear("Log.entryAdded", { entry: { level: "error", text: "404", url, timestamp: 1 } });
  on["Runtime.enable"] = () => {
    context(1, "main", URL);
    context(2, "inner", FRAME);
    log("Ours", 1);
    log("Theirs", 2);
    // Of one that is gone.
    log("Theirs", 0, FRAME);
    log("Ours", 1);
  };
  on["Log.enable"] = () => {
    failed(`${FRAME}theirs`);
    failed("https://api.example/ours");
  };
  const { lines, others } = await look.console(mayTell);
  expect(lines.map(({ text, times, from }) => [text, times, from])).toEqual([
    ["Ours", 2, "a.js:1"],
    ["404", 1, "https://api.example/ours"],
  ]);
  expect(others).toBe(3);
});

test("what a form has sent is not sent again when the page is loaded anew", async () => {
  for (const name of ["load", "networkIdle"]) hear("Page.lifecycleEvent", { loaderId: "next", name });
  const loads = () => sent.splice(0).filter((one) => /^Page\.(navigate|reload)/.test(one));
  await look.reload();
  expect(loads()).toEqual([`Page.navigate ${URL}`]);
  url = `${URL}#pay`;
  history = [
    { url: URL, transitionType: "form_submit" },
    { url, transitionType: "link" },
  ];
  await look.reload();
  expect(loads()).toEqual([`Page.navigate ${URL}`]);
  history = [{ url, transitionType: "typed" }];
  on["Page.reload"] = () => hear("Page.frameNavigated", { frame: { id: "main", loaderId: "next" } });
  await look.reload();
  expect(loads()).toEqual(["Page.reload"]);
});
