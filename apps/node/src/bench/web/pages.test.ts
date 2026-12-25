import { PAGE_RESTS_MS, WEB } from "@veynode/protocol";
import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { published } from "./electron";
import { type Viewer, WebPages } from "./pages";

/**
 * Says what it is told, and answers as a browser does. `Test.end`: the page closes itself. `Test.alert`: it asks.
 * `Test.twice`: it asks, and once more after the answer. `Test.hang`: a script in it runs without an end.
 * It says `Veynode.sized` when it is told a size after a key. `Test.popup`: it opens a small window. `Test.login`: its site
 * asks for a name and a password. `Test.sound`: it plays 60 parts of a sound. `Test.window`: it opens a window, as an
 * installed browser tells of it. A site named staging wants a name and a password. It takes no extension. `Test.busy`: it
 * gives no picture until it goes somewhere else. `Test.write`: somebody writes something in it.
 */
const BROWSER = `
import { appendFileSync } from "node:fs";
const log = (line) => appendFileSync(process.argv[2], line + "\\n");
const to = Bun.file(4).writer();
const say = (said) => { to.write(JSON.stringify(said) + "\\0"); to.flush(); };
let count = 0;
let hangs = false;
let more = 0;
let isPressed = false;
let url = "about:blank";
let page = "";
let windows = [];
let asksUs = false;
let isBusy = false;
let isWritten = false;
let late;
const answers = {
  "Target.createTarget": () => ({ targetId: (page = "page" + ++count) }),
  "Target.attachToTarget": () => ({ sessionId: "session" + ++count }),
  "Test.end": () => say({ method: "Target.targetDestroyed", params: { targetId: page } }),
  "Test.popup": () =>
    say({ method: "Veynode.popup", params: { targetId: "popup", opener: page, width: 480, height: 600 } }),
  "Test.login": () => say({ method: "Veynode.login", params: { targetId: page, id: 1, site: "staging.example" } }),
  "Test.window": (sessionId, { targetId, features: windowFeatures }) => {
    windows.push({ targetId, type: "page", openerId: page });
    say({ method: "Page.windowOpen", params: { windowFeatures }, sessionId });
    say({ method: "Target.targetCreated", params: { targetInfo: windows.at(-1) } });
  },
  "Target.getTargets": () => ({ targetInfos: windows }),
  "Target.closeTarget": (_, { targetId }) => {
    windows = windows.filter((one) => one.targetId !== targetId);
    log("closed " + targetId);
  },
  "Test.sound": (sessionId) => {
    for (let i = 0; i < 60; i++) say({ method: "Veynode.sound", params: { data: "AAAA" }, sessionId });
  },
  "Test.alert": (sessionId) =>
    say({ method: "Page.javascriptDialogOpening", params: { url, type: "alert", message: "Sure?" }, sessionId }),
  "Test.twice": (sessionId) => { more = 1; answers["Test.alert"](sessionId); },
  "Page.handleJavaScriptDialog": (sessionId) => void (more-- > 0 && answers["Test.alert"](sessionId)),
  "Input.dispatchKeyEvent": () => void (isPressed = true),
  "Emulation.setDeviceMetricsOverride": (sessionId) => void (isPressed && say({ method: "Veynode.sized", params: {}, sessionId })),
  "Test.hang": () => void (hangs = true),
  "Test.busy": () => void (isBusy = true),
  "Page.getFrameTree": () => ({ frameTree: { frame: { id: "f", url, loaderId: "l" } } }),
  // Who listens later hears of it too.
  "Page.setLifecycleEventsEnabled": (sessionId) => {
    for (const name of url === "about:blank" ? [] : ["load", "networkIdle"])
      say({ method: "Page.lifecycleEvent", params: { loaderId: "l", name }, sessionId });
  },
  "Fetch.enable": () => void (asksUs = true),
  "Fetch.continueWithAuth": (_, { requestId, authChallengeResponse: { response, username, password } }) =>
    log([requestId, response, username, password].join(" ")),
  "Page.navigate": (sessionId, params) => {
    if (params.url.includes("staging")) {
      if (!asksUs) return { loaderId: "l", errorText: "net::ERR_INVALID_AUTH_CREDENTIALS" };
      const authChallenge = { origin: "https://staging.example" };
      say({ method: "Fetch.authRequired", params: { requestId: "r1", authChallenge }, sessionId });
    }
    url = params.url;
    if (late) {
      log("Page.rests");
      say({ id: late, result: {} });
    }
    answers["Page.setLifecycleEventsEnabled"](sessionId);
    return { loaderId: "l" };
  },
  "Test.write": () => void (isWritten = true),
  "Runtime.evaluate": () => ({ result: { value: isWritten } }),
  "Browser.close": () => setTimeout(() => { log("end"); process.exit(); }, 100),
};
log(process.argv.includes("--mute-audio") ? "start silent" : "start");
let text = "";
for await (const chunk of Bun.file(3).stream()) {
  const parts = (text + Buffer.from(chunk)).split("\\0");
  text = parts.pop();
  for (const { id, method, params, sessionId } of parts.map((part) => JSON.parse(part))) {
    log(method);
    if (method === "Extensions.loadUnpacked") {
      say({ id, error: { message: "Method not available" } });
      continue;
    }
    if (isBusy && method === "Page.captureScreenshot") {
      late = id;
      continue;
    }
    if (hangs && /^(Emulation|Runtime|Page\\.getFrameTree)/.test(method)) continue;
    const result = answers[method]?.(sessionId, params) ?? {};
    say({ id, result: method === "Browser.close" ? {} : result });
  }
}
`;

let folder: string;
let program: string;
let pages: WebPages;
const ofPages = () =>
  readFileSync(join(folder, "log"), "utf8")
    .split("\n")
    .filter((line) => /^(start|end|Target\.|Page\.)/.test(line));

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "veynode-web-"));
  const own = join(folder, "own", published()?.version ?? "none");
  program = join(own, process.platform === "darwin" ? "Veynode.app/Contents/MacOS/Electron" : "electron");
  mkdirSync(dirname(program), { recursive: true });
  await Bun.write(join(folder, "browser.js"), BROWSER);
  await Bun.write(program, `#!/bin/sh\nexec "${process.execPath}" "${folder}/browser.js" "${folder}/log" "$@"\n`);
  chmodSync(program, 0o755);
  pages = new WebPages({ home: join(folder, "home"), own: join(folder, "own"), program: "", page: "" });
});
afterEach(async () => {
  await pages.stop();
  rmSync(folder, { recursive: true });
});

const open = (closed: Viewer["closed"] = () => {}) => pages.open("tab", false, { send: () => {}, closed });
const command = (method: string, params?: object) =>
  Uint8Array.of(WEB.text, ...new TextEncoder().encode(JSON.stringify({ id: 1, method, params })));

test.if(published() !== undefined)("a page that has ended by itself is not shown again", async () => {
  const ended = Promise.withResolvers<string | undefined>();
  const { watching, opened } = open((_taken, why) => ended.resolve(why));
  await opened;
  watching.type(command("Test.end"));
  expect(await ended.promise).toBe("The page has ended");
  await open().opened;
  expect(ofPages().filter((line) => line === "Target.createTarget")).toHaveLength(2);
});

test.if(published() !== undefined)("who comes next finds a page that waits for no answer", async () => {
  await open().opened;
  await open().opened;
  // The new one listens before the old one is gone.
  expect(ofPages().slice(4)).toEqual([
    "Page.handleJavaScriptDialog",
    "Target.attachToTarget",
    "Page.enable",
    "Target.detachFromTarget",
  ]);
});

test.if(published() !== undefined)("a page that a phone had is still one of a phone for who comes next", async () => {
  const { watching, opened } = open();
  await opened;
  watching.type(command("Emulation.setUserAgentOverride", { userAgent: "Android" }));
  await open().opened;
  // What the first one asked is through before this is answered.
  await pages.look("tab", "http://localhost/", async () => {});
  const named = readFileSync(join(folder, "log"), "utf8").match(/Emulation.setUserAgentOverride/g);
  expect(named).toHaveLength(2);
});

test.if(published() !== undefined)("nor for the answer to what it asks right after that", async () => {
  const asks = Promise.withResolvers<void>();
  const { watching, opened } = pages.open("tab", false, { send: () => asks.resolve(), closed: () => {} });
  await opened;
  watching.type(command("Test.twice"));
  await asks.promise;
  await open().opened;
  expect(ofPages().filter((line) => line === "Page.handleJavaScriptDialog")).toHaveLength(2);
});

test.if(published() !== undefined)(
  "a page is told its size again after a key, which may have cost it that",
  async () => {
    const sized = Promise.withResolvers<void>();
    const send = (_kind: number, payload: Uint8Array) =>
      void (new TextDecoder().decode(payload).includes("Veynode.sized") && sized.resolve());
    const { watching, opened } = pages.open("tab", false, { send, closed: () => {} });
    await opened;
    watching.type(command("Input.dispatchKeyEvent"));
    await sized.promise;
  },
);

test.if(published() !== undefined)("a page that hangs is there for who comes back to it", async () => {
  const { watching, opened } = open();
  await opened;
  watching.type(command("Test.hang"));
  watching.leave();
  expect(await open().opened).toEqual({ engine: "Veynode", isYours: false });
});

test.if(published() !== undefined)("a browser starts once the one before has ended", async () => {
  await open().opened;
  const cleared = pages.clear();
  await open().opened;
  await cleared;
  expect(ofPages().filter((line) => /^(start|end)$/.test(line))).toEqual(["start", "end", "start"]);
});

/** What the page's viewer hears of `method`, first. */
const heard = (method: string, id = "tab") => {
  const said = Promise.withResolvers<object>();
  const ended = Promise.withResolvers<string | undefined>();
  const send = (_kind: number, payload: Uint8Array) => {
    const one = JSON.parse(new TextDecoder().decode(payload)) as { method?: string; params: object };
    if (one.method === method) said.resolve(one.params);
  };
  const { watching, opened } = pages.open(id, false, { send, closed: (_taken, why) => ended.resolve(why) });
  return { watching, opened, said: said.promise, ended: ended.promise };
};

test.if(published() !== undefined)(
  "a small window of a page is there for who comes later, and ends with it",
  async () => {
    const first = heard("Veynode.popup");
    await first.opened;
    first.watching.type(command("Test.popup"));
    expect(await first.said).toEqual({ id: "tab/popup", width: 480, height: 600 });
    const popup = heard("", "tab/popup");
    await popup.opened;
    const next = heard("Veynode.popup");
    expect(await next.said).toMatchObject({ id: "tab/popup" });
    next.watching.type(command("Test.end"));
    expect(await popup.ended).toBe("The page was closed");
    expect(() => heard("", "tab/popup")).toThrow("This window has closed");
  },
);

test.if(published() !== undefined)("a site that waits for a password asks who comes back too", async () => {
  const first = heard("Veynode.login");
  await first.opened;
  first.watching.type(command("Test.login"));
  await first.said;
  first.watching.leave();
  expect(await heard("Veynode.login").said).toEqual({ id: 1, site: "staging.example" });
});

test.if(published() !== undefined)(
  "a line that is too slow for the sound gets no more than a second of it",
  async () => {
    let sounds = 0;
    let answered = Promise.withResolvers<void>();
    const send: Viewer["send"] = (kind, bytes) => {
      if (kind === WEB.sound) sounds++;
      else if (kind === WEB.text && "id" in JSON.parse(new TextDecoder().decode(bytes))) answered.resolve();
    };
    const { watching, opened } = pages.open("tab", false, { send, closed: () => {} });
    await opened;
    const say = async (method: string, params?: object) => {
      answered = Promise.withResolvers();
      watching.type(command(method, params));
      await answered.promise;
    };
    await say("Veynode.show", { width: 800, height: 600, scale: 1, mobile: false, form: "video", rate: 60 });
    await say("Test.sound");
    expect(sounds).toBe(50);
    await say("Veynode.heard", { count: 10 });
    await say("Test.sound");
    expect(sounds).toBe(60);
  },
);

const URL = "http://localhost:5173/";
const look = () =>
  pages.look("tab", URL, async (look) => {
    await look.settled();
    return (await look.where()).url;
  });

test.if(published() !== undefined)("an agent and a person who come at the same time get the same page", async () => {
  const looked = look();
  await open().opened;
  expect(await looked).toBe(URL);
  await Promise.all([look(), look(), open().opened]);
  expect(ofPages().filter((line) => line === "Target.createTarget")).toHaveLength(1);
});

test.if(published() !== undefined)("a page that nobody watches rests, and draws again for an agent", async () => {
  const { watching, opened } = open();
  await opened;
  watching.leave();
  while (!ofPages().includes("Page.captureScreenshot")) await new Promise(setImmediate);
  await look();
  const drawn = ofPages().filter((line) => /Screen/.test(line));
  expect(drawn).toEqual(["Page.captureScreenshot", "Page.startScreencast", "Page.stopScreencast"]);
});

/** What the browser has been told by then is through after it. */
const later = async (ms: number) => {
  jest.advanceTimersByTime(ms);
  for (let i = 0; i < 50; i++) await new Promise(setImmediate);
};

test.if(published() !== undefined)(
  "a page nobody looks at ends after a while, unless something is written in it",
  async () => {
    const { watching, opened } = open();
    await opened;
    jest.useFakeTimers();
    try {
      watching.leave();
      await later(PAGE_RESTS_MS - 1);
      expect(pages.isOpen("tab")).toBe(true);
      // Who comes back has it for as long again.
      const again = open();
      await again.opened;
      await later(PAGE_RESTS_MS);
      expect(pages.isOpen("tab")).toBe(true);
      again.watching.type(command("Test.write"));
      again.watching.leave();
      jest.advanceTimersByTime(PAGE_RESTS_MS);
      const asked = () => readFileSync(join(folder, "log"), "utf8").includes("Runtime.evaluate");
      while (!asked()) await new Promise(setImmediate);
      await later(0);
      expect(pages.isOpen("tab")).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  },
);

test.if(published() !== undefined)(
  "so does one whose watcher looks at something else, and they hear of it",
  async () => {
    const ended = Promise.withResolvers<string | undefined>();
    const { watching, opened } = open((_taken, why) => ended.resolve(why));
    await opened;
    jest.useFakeTimers();
    try {
      watching.type(command("Veynode.hide"));
      watching.type(
        command("Veynode.show", { width: 1, height: 1, scale: 1, mobile: false, form: "pictures", rate: 1 }),
      );
      await later(PAGE_RESTS_MS);
      expect(pages.isOpen("tab")).toBe(true);
      watching.type(command("Veynode.hide"));
      jest.advanceTimersByTime(PAGE_RESTS_MS);
      expect(await ended.promise).toContain("nobody looked");
      expect(pages.isOpen("tab")).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  },
);

test.if(published() !== undefined)("one that was too busy to rest until an agent came draws for it", async () => {
  const { watching, opened } = open();
  await opened;
  watching.type(command("Test.busy"));
  jest.useFakeTimers();
  watching.leave();
  while (!ofPages().includes("Page.captureScreenshot")) await new Promise(setImmediate);
  // Nobody waits for it any longer.
  jest.advanceTimersByTime(1000);
  jest.useRealTimers();
  await pages.look("tab", URL, async () => {
    while (ofPages().lastIndexOf("Page.stopScreencast") < ofPages().indexOf("Page.rests"))
      await new Promise(setImmediate);
  });
});

test.if(published() !== undefined)("an agent hears at once what the page waits for", async () => {
  await look();
  const { watching, opened } = open();
  await opened;
  watching.type(command("Test.alert"));
  await expect(look()).rejects.toThrow("The page asks the person something (alert: Sure?), and waits for that");
});

test("a browser that takes no extension could not keep a page silent, and is started so that it plays nothing", async () => {
  const found = () => [{ id: "old", name: "Old", program, folder }];
  pages = new WebPages({ home: join(folder, "home"), own: join(folder, "none"), program: "", page: "", found });
  await open().opened;
  expect(ofPages().filter((line) => /^(start|end)/.test(line))).toEqual(["start", "end", "start silent"]);
});

test("a small window is shown in such a browser too, and any other is closed", async () => {
  const found = () => [{ id: "old", name: "Old", program, folder }];
  pages = new WebPages({ home: join(folder, "home"), own: join(folder, "none"), program: "", page: "", found });
  const { watching, opened, said } = heard("Veynode.popup");
  expect(await opened).toEqual({ engine: "Old", isYours: false });
  watching.type(command("Test.window", { targetId: "tab1", features: ["toolbar"] }));
  while (!readFileSync(join(folder, "log"), "utf8").includes("closed tab1")) await new Promise(setImmediate);
  watching.type(command("Test.window", { targetId: "small", features: ["width=300", "height=400"] }));
  expect(await said).toEqual({ id: "tab/small", width: 300, height: 400 });
  expect(readFileSync(join(folder, "log"), "utf8")).not.toContain("closed small");
});

test("a site that wants a password has who watches asked in such a browser too", async () => {
  const found = () => [{ id: "old", name: "Old", program, folder }];
  pages = new WebPages({ home: join(folder, "home"), own: join(folder, "none"), program: "", page: "", found });
  const { watching, opened, said } = heard("Veynode.login");
  await opened;
  watching.type(command("Page.navigate", { url: "https://staging.example/" }));
  expect(await said).toEqual({ id: 1, site: "staging.example" });
  watching.type(command("Veynode.login", { id: 1, name: "ada", password: "secret" }));
  while (!readFileSync(join(folder, "log"), "utf8").includes("r1 ProvideCredentials ada secret"))
    await new Promise(setImmediate);
});

test("such a browser can be ended while it is started once more", async () => {
  const found = () => [{ id: "old", name: "Old", program, folder }];
  pages = new WebPages({ home: join(folder, "home"), own: join(folder, "none"), program: "", page: "", found });
  const { opened } = open();
  opened.catch(() => {});
  // Refused, and on its way out: the second one is not there yet.
  while (!existsSync(join(folder, "log")) || !readFileSync(join(folder, "log"), "utf8").includes("Browser.close"))
    await new Promise((done) => setImmediate(done));
  await pages.stop();
  expect(ofPages().filter((line) => /^(start|end)/.test(line))).toEqual(["start", "end", "start silent", "end"]);
});
