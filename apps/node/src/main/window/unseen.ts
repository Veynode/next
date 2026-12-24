import type { WebShow } from "@veynode/protocol";
import { BrowserWindow, ipcMain, session, type WebContents, webContents } from "electron";
import { join } from "node:path";

import { askInApp, browsing, HERE } from "./browsing";
import type { Command, Pipe } from "./pipe";

type Shown = { window: BrowserWindow; sessionId?: string; encoder?: BrowserWindow | undefined };

const ENCODERS = "encoder";
/** An encoder begins a new one with each size: more than this it does not have. */
const GENERATIONS = 1000;
const SEEN_BY_NOBODY = { show: false, skipTaskbar: true, focusable: false } as const;
/** Printing would ask whoever sits here for a printer, and wait. */
const NO_PRINT = {
  runImmediately: true,
  source: `window.print = () => {}
{
  const run = Document.prototype.execCommand
  Document.prototype.execCommand = function (name, ...rest) {
    return /^print$/i.test(name) ? false : run.call(this, name, ...rest)
  }
}`,
};

/**
 * Pages in windows that nobody sees on this computer: the node shows them to who watches from elsewhere. It asks for
 * them as it asks any other browser, in the DevTools protocol.
 */
export class Unseen {
  readonly #pipe: Pipe;
  readonly #pages = new Map<string, Shown>();
  #attached = 0;
  #shows = 0;

  constructor(pipe: Pipe) {
    this.#pipe = pipe;
    ipcMain.on("frame", ({ sender }, bytes: Uint8Array) => {
      for (const { encoder, sessionId } of this.#pages.values())
        if (encoder?.webContents === sender)
          pipe.tell("Veynode.frame", { data: Buffer.from(bytes).toString("base64") }, sessionId);
    });
  }

  /** Who watches would not get what a page has them keep, and here it would be asked where to put it. */
  keepNothing(): void {
    browsing().on("will-download", (event, _item, page) => {
      if (this.#pages.has(String(page.id))) event.preventDefault();
    });
  }

  get isEmpty(): boolean {
    return this.#pages.size === 0;
  }

  async answer({ method, params, sessionId }: Command): Promise<object | void> {
    if (method === "Target.createTarget") return { targetId: await this.#open() };
    if (method === "Target.closeTarget") return this.#close(params.targetId as string);
    if (method === "Target.attachToTarget") return { sessionId: this.#attach(params.targetId as string) };
    if (method === "Target.detachFromTarget")
      return this.#get(params.sessionId as string).window.webContents.debugger.detach();
    const page = this.#get(sessionId);
    if (method === "Veynode.show") return await this.#show(page, params as WebShow);
    if (method === "Veynode.drawn") return page.encoder?.webContents.send("drawn", params.number);
    if (method === "Veynode.hide") return hide(page);
    const contents = page.window.webContents;
    // Once it was recorded it sleeps, and gives no picture any more. To be asked for a px of it wakes it.
    if (method === "Page.startScreencast") contents.capturePage({ x: 0, y: 0, width: 1, height: 1 }).catch(() => {});
    return (await contents.debugger.sendCommand(method, params)) as object;
  }

  closeAll(): void {
    for (const targetId of [...this.#pages.keys()]) this.#close(targetId);
  }

  async #open(): Promise<string> {
    const window = new BrowserWindow({
      ...SEEN_BY_NOBODY,
      ...{ width: 1280, height: 800, frame: false },
      webPreferences: {
        ...{ session: browsing(), backgroundThrottling: false },
        // A page that fills the screen would bring its window to this one.
        disableHtmlFullscreenWindowResize: true,
      },
    });
    const { webContents: page } = window;
    const targetId = String(page.id);
    this.#pages.set(targetId, { window });
    /** By itself. */
    const ended = (how: string) => {
      if (!this.#pages.has(targetId)) return;
      this.#close(targetId);
      this.#pipe.tell(how, { targetId });
    };
    window.on("closed", () => ended("Target.targetDestroyed"));
    page.on("render-process-gone", () => ended("Target.targetCrashed"));
    page.setAudioMuted(true);
    askInApp(page);
    // Nobody is here to be asked whether what they wrote there may go.
    page.on("will-prevent-unload", (event) => event.preventDefault());
    // Who watches hears of it (`Page.windowOpen`) and opens a tab.
    page.setWindowOpenHandler(() => ({ action: "deny" }));
    page.debugger.on("message", (_event, method, params: object) => {
      const { sessionId } = this.#pages.get(targetId) ?? {};
      if (sessionId !== undefined) this.#pipe.tell(method, params, sessionId);
    });
    await window.loadURL("about:blank");
    return targetId;
  }

  #attach(targetId: string): string {
    const page = this.#pages.get(targetId);
    if (!page) throw new Error("There is no such page");
    const { debugger: tools } = page.window.webContents;
    tools.attach("1.3");
    // The first makes the second count.
    for (const [method, params] of [["Page.enable"], ["Page.addScriptToEvaluateOnNewDocument", NO_PRINT]] as const)
      tools.sendCommand(method, params).catch(() => {});
    return (page.sessionId = `${targetId}-${++this.#attached}`);
  }

  #get(sessionId: string | undefined): Shown {
    const page = [...this.#pages.values()].find((one) => one.sessionId === sessionId);
    if (!page || sessionId === undefined) throw new Error("There is no such page");
    return page;
  }

  #close(targetId: string): void {
    const page = this.#pages.get(targetId);
    this.#pages.delete(targetId);
    if (!page) return;
    hide(page);
    if (!page.window.isDestroyed()) page.window.destroy();
  }

  async #show(page: Shown, show: WebShow): Promise<void> {
    page.window.setContentSize(show.width, show.height);
    hide(page);
    // What makes the video asks which page it is to have.
    session.fromPartition(ENCODERS).setDisplayMediaRequestHandler((request, answer) => {
      const asks = request.frame && webContents.fromFrame(request.frame);
      const one = [...this.#pages.values()].find(({ encoder }) => encoder?.webContents === asks);
      answer(one ? { video: one.window.webContents.mainFrame } : {});
    });
    const encoder = new BrowserWindow({
      ...SEEN_BY_NOBODY,
      webPreferences: { partition: ENCODERS, preload: join(HERE, "recorder.js"), backgroundThrottling: false },
    });
    page.encoder = encoder;
    await encoder.loadFile(join(HERE, "empty.html"));
    if (page.encoder !== encoder) return;
    // What shows it knows by the number that these are the pictures of another encoder.
    await run(encoder.webContents, `begin(${JSON.stringify(show)}, ${++this.#shows * GENERATIONS})`);
  }
}

function hide(page: Shown): void {
  page.encoder?.destroy();
  page.encoder = undefined;
}

/** The world that a preload script has for itself. */
const OWN_WORLD = 999;
/** As if the person had pressed something, which it takes to record a page. */
const run = (page: WebContents, code: string) => page.executeJavaScriptInIsolatedWorld(OWN_WORLD, [{ code }], true);
