import { WEB } from "@veynode/protocol";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { published } from "./electron";
import { type Viewer, WebPages } from "./pages";

/**
 * Says what it is told, and answers as a browser does. `Test.end`: the page closes itself. `Test.alert`: it asks.
 * `Test.hang`: a script in it runs without an end.
 */
const BROWSER = `
import { appendFileSync } from "node:fs";
const log = (line) => appendFileSync(process.argv[2], line + "\\n");
const to = Bun.file(4).writer();
const say = (said) => { to.write(JSON.stringify(said) + "\\0"); to.flush(); };
let count = 0;
let hangs = false;
let url = "about:blank";
const answers = {
  "Target.createTarget": () => ({ targetId: "page" + ++count }),
  "Target.attachToTarget": () => ({ sessionId: "session" + ++count }),
  "Test.end": () => say({ method: "Target.targetDestroyed", params: { targetId: "page" + (count - 1) } }),
  "Test.alert": (sessionId) =>
    say({ method: "Page.javascriptDialogOpening", params: { url, type: "alert", message: "Sure?" }, sessionId }),
  "Test.hang": () => void (hangs = true),
  "Page.getFrameTree": () => ({ frameTree: { frame: { id: "f", url, loaderId: "l" } } }),
  "Page.navigate": (sessionId, params) => {
    url = params.url;
    for (const name of ["load", "networkIdle"])
      say({ method: "Page.lifecycleEvent", params: { loaderId: "l", name }, sessionId });
    return { loaderId: "l" };
  },
  "Runtime.evaluate": () => ({ result: { value: 0 } }),
  "Browser.close": () => setTimeout(() => { log("end"); process.exit(); }, 100),
};
log("start");
let text = "";
for await (const chunk of Bun.file(3).stream()) {
  const parts = (text + Buffer.from(chunk)).split("\\0");
  text = parts.pop();
  for (const { id, method, params, sessionId } of parts.map((part) => JSON.parse(part))) {
    log(method);
    if (hangs && /^(Emulation|Runtime|Page\\.getFrameTree)/.test(method)) continue;
    const result = answers[method]?.(sessionId, params) ?? {};
    say({ id, result: method === "Browser.close" ? {} : result });
  }
}
`;

let folder: string;
let pages: WebPages;
const ofPages = () =>
  readFileSync(join(folder, "log"), "utf8")
    .split("\n")
    .filter((line) => /^(start|end|Target\.|Page\.)/.test(line));

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "veynode-web-"));
  const own = join(folder, "own", published()?.version ?? "none");
  const program = join(own, process.platform === "darwin" ? "Veynode.app/Contents/MacOS/Electron" : "electron");
  mkdirSync(dirname(program), { recursive: true });
  await Bun.write(join(folder, "browser.js"), BROWSER);
  await Bun.write(program, `#!/bin/sh\nexec "${process.execPath}" "${folder}/browser.js" "${folder}/log"\n`);
  chmodSync(program, 0o755);
  pages = new WebPages({ home: join(folder, "home"), own: join(folder, "own"), program: "", page: "" });
});
afterEach(async () => {
  await pages.stop();
  rmSync(folder, { recursive: true });
});

const open = (closed: Viewer["closed"] = () => {}) => pages.open("tab", false, { send: () => {}, closed });
const command = (method: string) =>
  Uint8Array.of(WEB.text, ...new TextEncoder().encode(JSON.stringify({ id: 1, method })));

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
  expect(ofPages().slice(4)).toEqual([
    "Page.handleJavaScriptDialog",
    "Target.detachFromTarget",
    "Target.attachToTarget",
  ]);
});

test.if(published() !== undefined)("a page that hangs is there for who comes back to it", async () => {
  const { watching, opened } = open();
  await opened;
  watching.type(command("Test.hang"));
  watching.leave();
  expect(await open().opened).toEqual({ engine: "Veynode" });
});

test.if(published() !== undefined)("a browser starts once the one before has ended", async () => {
  await open().opened;
  const cleared = pages.clear();
  await open().opened;
  await cleared;
  expect(ofPages().filter((line) => /^(start|end)$/.test(line))).toEqual(["start", "end", "start"]);
});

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

test.if(published() !== undefined)("an agent hears at once what the page waits for", async () => {
  await look();
  const { watching, opened } = open();
  await opened;
  watching.type(command("Test.alert"));
  await expect(look()).rejects.toThrow("The page asks the person something (alert: Sure?), and waits for that");
});
