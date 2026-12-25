import type { WebListen, WebLoginAnswer, WebShow } from "@veynode/protocol";
import {
  BrowserWindow,
  type BrowserWindowConstructorOptions,
  type DownloadItem,
  type HandlerDetails,
  ipcMain,
  session,
  type WebContents,
  webContents,
  type WindowOpenHandlerResponse,
} from "electron";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

import { askInApp, browsing, HERE } from "./browsing";
import { answerLogin, showsLogins } from "./logins";
import type { Command, Pipe } from "./pipe";
import { guestWith, MOST_POPUPS } from "./seen";
import { ask } from "./ask";
import { Sessions } from "./sessions";

/** `sessionId`: of who watches it, and `form` how they hear it. `opener`: the page that has opened it, of a small window. */
type Shown = {
  window: BrowserWindow;
  sessionId?: string | undefined;
  encoder?: BrowserWindow | undefined;
  form?: WebListen["form"];
  opener?: string;
};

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
  readonly #sessions: Sessions;
  readonly #pages = new Map<string, Shown>();
  readonly #downloads = new Map<string, DownloadItem>();
  /** Where the node wants what is downloaded. */
  #folder: string | undefined;
  #shows = 0;

  constructor(pipe: Pipe) {
    this.#pipe = pipe;
    this.#sessions = new Sessions(pipe);
    for (const what of ["frame", "sound"])
      ipcMain.on(what, ({ sender }, bytes: Uint8Array) => {
        for (const { encoder, sessionId } of this.#pages.values())
          if (encoder?.webContents === sender)
            pipe.tell(`Veynode.${what}`, { data: Buffer.from(bytes).toString("base64") }, sessionId);
      });
    showsLogins((page, login) => {
      const targetId = String(page.id);
      if (this.#pages.has(targetId)) pipe.tell("Veynode.login", { ...login, targetId });
      return this.#pages.has(targetId);
    });
  }

  /** What a page has who watches it keep goes to the node, which has it for them. By itself Electron asks here where to. */
  keepForNode(): void {
    browsing().on("will-download", (event, item, page) => {
      const targetId = String(page.id);
      if (!this.#pages.has(targetId)) return;
      if (this.#folder === undefined) return event.preventDefault();
      const id = randomUUID();
      this.#downloads.set(id, item);
      item.setSavePath(join(this.#folder, id));
      this.#pipe.tell("Veynode.download", { targetId, id, name: item.getFilename() });
      const tell = (state: string) =>
        this.#pipe.tell("Veynode.downloaded", {
          ...{ guid: id, state },
          ...{ receivedBytes: item.getReceivedBytes(), totalBytes: item.getTotalBytes() },
        });
      item.on("updated", (_event, state) => (state === "interrupted" ? item.cancel() : tell("inProgress")));
      item.once("done", (_event, state) => {
        this.#downloads.delete(id);
        tell(state === "completed" ? "completed" : "canceled");
      });
    });
  }

  get isEmpty(): boolean {
    return this.#pages.size === 0;
  }

  async answer(command: Command): Promise<object | void> {
    const { method, params, sessionId } = command;
    const targetId = params.targetId as string;
    if (method === "Target.createTarget") return { targetId: await this.#open() };
    if (method === "Target.closeTarget") return this.#close(targetId);
    if (method === "Target.attachToTarget") {
      const page = this.#pages.get(targetId)?.window.webContents ?? guestWith(Number(targetId));
      return { sessionId: await this.#sessions.attach(page) };
    }
    if (method === "Target.detachFromTarget") return await this.#sessions.detach(params.sessionId as string);
    if (method === "Veynode.answer") {
      const { accept, promptText } = params;
      const answer = { accept, ...(promptText !== undefined && { promptText }) };
      return await ask(guestWith(Number(targetId)), "Page.handleJavaScriptDialog", answer);
    }
    if (method === "Veynode.downloads") return void (this.#folder = params.folder as string);
    if (method === "Browser.cancelDownload") return this.#downloads.get(params.guid as string)?.cancel();
    if (method === "Veynode.login") return answerLogin(params as WebLoginAnswer);
    if (method === "Page.printToPDF") {
      // Electron has it, but not among its tools.
      const file = await this.#sessions.of(sessionId).printToPDF({ printBackground: true });
      return { data: file.toString("base64") };
    }
    if (!method.startsWith("Veynode.")) {
      if (method === "Page.startScreencast") wake(this.#sessions.of(sessionId));
      return await this.#sessions.send(command);
    }
    const page = this.#pages.get(String(this.#sessions.of(sessionId).id));
    if (!page) throw new Error("There is no such page");
    if (method === "Veynode.show") return await this.#show(page, params as WebShow, sessionId);
    if (method === "Veynode.drawn") return page.encoder?.webContents.send("drawn", params.number);
    if (method === "Veynode.listen") {
      page.form = (params as WebListen).form;
      return page.encoder?.webContents.send("listen", page.form);
    }
    if (method === "Veynode.hide") return hide(page);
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
        // As in any other browser: with a sound only once somebody has pressed something in it.
        autoplayPolicy: "document-user-activation-required",
        // A page that fills the screen would bring its window to this one.
        disableHtmlFullscreenWindowResize: true,
      },
    });
    await window.loadURL("about:blank");
    return this.#take({ window });
  }

  #take(shown: Shown): string {
    const { window } = shown;
    const { webContents: page } = window;
    const targetId = String(page.id);
    this.#pages.set(targetId, shown);
    /** By itself. */
    const ended = (how: string) => {
      if (!this.#pages.has(targetId)) return;
      this.#close(targetId);
      this.#pipe.tell(how, { targetId });
    };
    window.on("closed", () => ended("Target.targetDestroyed"));
    page.on("render-process-gone", () => ended("Target.targetCrashed"));
    // Who watches hears it, and nobody is here.
    page.setAudioMuted(true);
    askInApp(page);
    // Nobody is here to be asked whether what they wrote there may go.
    page.on("will-prevent-unload", (event) => event.preventDefault());
    page.setWindowOpenHandler((wanted) => this.#popup(targetId, wanted));
    page.debugger.attach("1.3");
    // The first makes the second count.
    for (const [method, params] of [["Page.enable"], ["Page.addScriptToEvaluateOnNewDocument", NO_PRINT]] as const)
      page.debugger.sendCommand(method, params).catch(() => {});
    return targetId;
  }

  /**
   * A small window of a page's own says something back to it, as after a sign-in: so there is one, which who watches the
   * page sees over it. Of any other they hear (`Page.windowOpen`), and it gets a tab.
   */
  #popup(opener: string, { disposition }: HandlerDetails): WindowOpenHandlerResponse {
    const popups = [...this.#pages.values()].filter((page) => page.opener !== undefined);
    if (disposition !== "new-window" || popups.length >= MOST_POPUPS) return { action: "deny" };
    const createWindow = (wanted: BrowserWindowConstructorOptions) => {
      const { width = 520, height = 640, webPreferences } = wanted;
      // The page that Electron has made for it, which its types leave out.
      const { webContents: made } = wanted as { webContents?: WebContents };
      const window = new BrowserWindow({
        ...SEEN_BY_NOBODY,
        ...{ width, height, frame: false },
        ...(webPreferences && { webPreferences }),
        ...(made && { webContents: made }),
      });
      window.webContents.setBackgroundThrottling(false);
      const targetId = this.#take({ window, opener });
      this.#pipe.tell("Veynode.popup", { targetId, opener, width, height });
      return window.webContents;
    };
    return { action: "allow", createWindow };
  }

  #close(targetId: string): void {
    const page = this.#pages.get(targetId);
    this.#pages.delete(targetId);
    if (!page) return;
    hide(page);
    if (!page.window.isDestroyed()) page.window.destroy();
  }

  async #show(page: Shown, show: WebShow, sessionId: string | undefined): Promise<void> {
    page.sessionId = sessionId;
    page.window.setContentSize(show.width, show.height);
    hide(page);
    // What makes the video asks which page it is to have.
    session.fromPartition(ENCODERS).setDisplayMediaRequestHandler((request, answer) => {
      const asks = request.frame && webContents.fromFrame(request.frame);
      const one = [...this.#pages.values()].find(({ encoder }) => encoder?.webContents === asks);
      const frame = one?.window.webContents.mainFrame;
      answer(frame ? { video: frame, audio: frame } : {});
    });
    const encoder = new BrowserWindow({
      ...SEEN_BY_NOBODY,
      webPreferences: { partition: ENCODERS, preload: join(HERE, "recorder.js"), backgroundThrottling: false },
    });
    page.encoder = encoder;
    await encoder.loadFile(join(HERE, "empty.html"));
    if (page.encoder !== encoder) return;
    // What shows it knows by the number that these are the pictures of another encoder.
    const words = [show, ++this.#shows * GENERATIONS, { form: page.form }].map((word) => JSON.stringify(word));
    await run(encoder.webContents, `begin(${words.join(", ")})`);
  }
}

/** Once it was recorded it sleeps, and gives no picture any more. To be asked for a px of it wakes it. */
const wake = (page: WebContents) => void page.capturePage({ x: 0, y: 0, width: 1, height: 1 }).catch(() => {});

function hide(page: Shown): void {
  page.encoder?.destroy();
  page.encoder = undefined;
}

/** The world that a preload script has for itself. */
const OWN_WORLD = 999;
/** As if the person had pressed something, which it takes to record a page. */
const run = (page: WebContents, code: string) => page.executeJavaScriptInIsolatedWorld(OWN_WORLD, [{ code }], true);
