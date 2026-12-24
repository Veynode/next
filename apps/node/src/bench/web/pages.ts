import {
  engineOf,
  isLocalAddress,
  OWN_ENGINE,
  type Results,
  WEB,
  type WebConfig,
  type WebEngines,
  type WebShow,
} from "@veynode/protocol";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { hasDesktop } from "../displays";
import type { Watching } from "../terminal";
import { type Cast, OwnCast, PictureCast, type SendPicture, VideoCast } from "./casts";
import { type BrowserEvent, BrowserProcess, type Fields } from "./cdp";
import { OwnBrowser } from "./electron";
import { foundBrowsers } from "./engines";
import { loadRecorder, RecordedCast, recorderSwitches } from "./recorder";

/** Who shows the page of a tab. */
export type Viewer = {
  send: SendPicture;
  /** It is not on its channel any more. */
  closed: (taken: boolean, why?: string) => void;
};
type Opened = Results["web/open"];
type Running = {
  id: string;
  process: BrowserProcess;
  /** The pages that this node has opened in it. */
  known: Set<string>;
  /** Pages that are being opened: they are heard of before the answer says which they are. */
  opening: number;
  /** Whether it makes a video of a page. */
  films: boolean;
};
/** A page that runs in a browser of this node's. */
type Page = {
  browser: Running;
  targetId: string;
  sessionId: string;
  /** What shows it to who watches. Without one nobody does. */
  cast?: Cast | undefined;
  /** That is being started or stopped, until this is through. */
  turn: Promise<void>;
};
type Target = { targetId: string; type: string };
type Tab = {
  viewer?: Viewer | undefined;
  page?: Promise<Page> | undefined;
  /** It is being shown to somebody, until this is through. */
  showing?: Promise<void> | undefined;
  rest?: Timer | undefined;
};

/** A page nobody looks at goes on for so long: what is written in its forms is still there. */
const REST_MS = 5 * 60_000;
/** A browser without a page is ended after this. */
const IDLE_MS = 30_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type WebOptions = {
  /** The node's folder. What the browsers keep of the pages is in there. */
  home: string;
  /** The folder for Veynode's own browser, which all nodes of this computer share. */
  own: string;
  /** The folder with what that one runs: see main/window/. */
  program: string;
  /** What opens the window when the person starts it from the Dock. */
  command?: string[] | undefined;
  /** The address of the web app, which the window shows. */
  page: string;
};

/** The web pages in the tabs beside the sessions, the browsers that show them, and the window of `vn desktop`. */
export class WebPages {
  readonly #options: WebOptions;
  readonly #own: OwnBrowser;
  readonly #tabs = new Map<string, Tab>();
  readonly #browsers = new Map<string, Promise<Running>>();
  readonly #idle = new Map<string, Timer>();
  /** Those on their way out. Only one at a time can have the folder with what the pages keep. */
  readonly #ending = new Map<string, Promise<void>>();
  /** By the session that the browser knows it as. */
  readonly #pages = new Map<string, { tab: Tab; page: Page }>();
  #hasWindow = false;
  #config: () => WebConfig = () => ({ engine: "" });
  #onChange: () => void = () => {};

  constructor(options: WebOptions) {
    this.#options = options;
    this.#own = new OwnBrowser(options.own, options.program, () => this.#onChange());
  }

  /** `onChange`: `engines` says something else. */
  begin(config: () => WebConfig, onChange: () => void): void {
    this.#config = config;
    this.#onChange = onChange;
  }

  get engines(): WebEngines {
    return { found: foundBrowsers().map(({ id, name }) => ({ id, name })), own: this.#own.told };
  }

  /** One of an earlier version does, too: the new one comes while it runs. */
  async install(): Promise<void> {
    if (this.#own.program === undefined) await this.#own.install();
  }

  async uninstall(): Promise<void> {
    if (this.#hasWindow) throw new Error("Close Veynode's window on that computer first: it runs on this browser");
    await this.#endBrowser(OWN_ENGINE, () => this.#own.remove());
  }

  /** Forgets all that the pages have kept here: cookies, sign-ins, files. */
  async clear(): Promise<void> {
    for (const [tabId, { viewer }] of this.#tabs) {
      viewer?.closed(false, "Browsing data was cleared");
      this.#drop(tabId);
    }
    // The window goes on, so its browser forgets while it runs.
    if (this.#hasWindow) await (await this.#browsers.get(OWN_ENGINE))?.process.send("Veynode.clear");
    const ids = [...(this.#hasWindow ? [] : [OWN_ENGINE]), ...foundBrowsers().map(({ id }) => id)];
    const forget = (id: string) => {
      // The app has something in there, too: where its window was, and what it keeps for itself.
      const kept = id === OWN_ENGINE ? join(this.#profile(id), "Partitions") : this.#profile(id);
      rmSync(kept, { recursive: true, force: true });
    };
    await Promise.all(ids.map((id) => this.#endBrowser(id, () => forget(id))));
  }

  /**
   * Shows the page of a tab, on a channel. `here`: who asks has it itself, so none runs for it in this node. `opened`
   * says when the page is there. A new one is empty: who watches it prepares it, and then sends it to its address.
   */
  open(tabId: string, here: boolean, viewer: Viewer): { watching: Watching; opened: Promise<Opened> } {
    const tab: Tab = this.#tabs.get(tabId) ?? {};
    this.#tabs.set(tabId, tab);
    clearTimeout(tab.rest);
    const before = tab.viewer;
    tab.viewer = viewer;
    before?.closed(true);
    if (here) this.#endPage(tab);
    const isShown = () => tab.viewer === viewer;
    // One after another: Electron lets in only one at a time, and who comes and goes fast would be two.
    const opened = here
      ? Promise.resolve({ engine: nameOf(OWN_ENGINE) })
      : (tab.showing ?? Promise.resolve()).then(() => {
          if (this.#tabs.get(tabId) !== tab) throw new Error("This tab is closed");
          return this.#show(tab);
        });
    tab.showing = opened.then(
      () => {},
      () => {},
    );
    const say = (message: object) => isShown() && viewer.send(WEB.text, encoder.encode(JSON.stringify(message)));
    return {
      opened,
      watching: {
        type: (bytes) => {
          if (!isShown() || bytes[0] !== WEB.text) return;
          const said = JSON.parse(decoder.decode(bytes.subarray(1))) as { id: number; method: string; params?: Fields };
          this.#command(tab, said.method, said.params ?? {}).then(
            (result) => say({ id: said.id, result }),
            (error: Error) => say({ id: said.id, error: { message: error.message } }),
          );
        },
        ack: () => {},
        resize: () => {},
        leave: () => {
          if (!isShown()) return;
          tab.viewer = undefined;
          void this.#command(tab, "Veynode.hide", {}).catch(() => {});
          // Nobody answers it any more, and the page would wait for ever.
          void this.#command(tab, "Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
          tab.rest = setTimeout(() => this.#drop(tabId), REST_MS);
        },
      },
    };
  }

  #drop(tabId: string): void {
    const tab = this.#tabs.get(tabId);
    if (!tab) return;
    clearTimeout(tab.rest);
    tab.viewer = undefined;
    this.#tabs.delete(tabId);
    this.#endPage(tab);
  }

  /** Opens the window with the web app, or brings it to the front. */
  async openWindow(): Promise<void> {
    if (!hasDesktop())
      throw new Error("Veynode was started without a desktop. In a terminal on the desktop, run: vn restart");
    await this.install();
    const { process } = await this.#browser(OWN_ENGINE);
    this.#hasWindow = true;
    this.#keep(OWN_ENGINE);
    await process.send("Veynode.openWindow", { url: this.#options.page });
  }

  async stop(): Promise<void> {
    for (const { rest } of this.#tabs.values()) clearTimeout(rest);
    await Promise.all([...this.#browsers.keys()].map((id) => this.#endBrowser(id)));
  }

  /** The page of a tab for who watches it now: the one there is, or a new one. */
  async #show(tab: Tab): Promise<Opened> {
    const engine = engineOf(this.engines, this.#config());
    if (engine === undefined) throw new Error("There is no browser on this computer yet");
    const there = await tab.page?.catch(() => undefined);
    if (there && there.browser.id !== engine) this.#endPage(tab);
    else if (there && tab.page) {
      if (await this.#attachAnew(tab, there)) return { engine: nameOf(engine) };
      this.#endPage(tab);
    }
    const page = this.#start(engine, tab);
    tab.page = page;
    page.catch(() => void (tab.page === page && (tab.page = undefined)));
    await page;
    return { engine: nameOf(engine) };
  }

  /** In a session of its own, who comes hears once more what there is, such as what is in the console. */
  async #attachAnew(tab: Tab, page: Page): Promise<boolean> {
    const { browser, sessionId, targetId } = page;
    const send = (method: string, params: Fields, to?: string) =>
      browser.process.send(method, params, to).catch(() => {});
    this.#pages.delete(sessionId);
    // Who comes would not hear of the question that stands there.
    await send("Page.handleJavaScriptDialog", { accept: false }, sessionId);
    // It is in the form and the size of who watched before.
    await this.#picture(tab, page, undefined);
    await send("Target.detachFromTarget", { sessionId });
    try {
      page.sessionId = await attach(browser, targetId);
    } catch {
      // It has ended meanwhile.
      return false;
    }
    this.#pages.set(page.sessionId, { tab, page });
    return true;
  }

  async #start(engine: string, tab: Tab): Promise<Page> {
    const browser = await this.#browser(engine);
    this.#keep(engine);
    // In a window of its own: one that shares it with another page gets the size of that window now and then.
    const targetId = await openIn(browser, { url: "about:blank", newWindow: true });
    const sessionId = await attach(browser, targetId);
    const page: Page = { browser, targetId, sessionId, turn: Promise.resolve() };
    this.#pages.set(sessionId, { tab, page });
    return page;
  }

  /** What who watches a page asks of it. */
  async #command(tab: Tab, method: string, params: Fields): Promise<Fields> {
    const page = await tab.page;
    if (!page) throw new Error("This page is not open any more");
    // These are for all of the browser, and not for one page.
    if (/^(Browser|Extensions|Target)\.|^Veynode\.(?!(drawn|show|hide)$)/.test(method))
      throw new Error("A page has no such command");
    if (method === "Veynode.drawn") page.cast?.drawn(params.number as number);
    else if (method === "Veynode.show") await this.#picture(tab, page, params as WebShow);
    else if (method === "Veynode.hide") await this.#picture(tab, page, undefined);
    else return await page.browser.process.send(method, params, page.sessionId);
    return {};
  }

  /** Has the page send its picture like this, or not at all. One after another: who is overtaken would never have one. */
  #picture(tab: Tab, page: Page, show: WebShow | undefined): Promise<void> {
    const { viewer } = tab;
    const turn = page.turn.then(async () => {
      await page.cast?.end();
      // Somebody else may have it by now, who asks for another one.
      page.cast = show && tab.viewer === viewer ? this.#cast(tab, page, show) : undefined;
      await page.cast?.begin();
    });
    page.turn = turn.catch(() => {});
    return turn;
  }

  #cast(tab: Tab, { browser, sessionId, targetId }: Page, show: WebShow): Cast {
    const { process } = browser;
    const { viewer } = tab;
    const send: SendPicture = (kind, payload) => void (tab.viewer === viewer && viewer?.send(kind, payload));
    const pictures = (send: SendPicture) => new PictureCast(process, sessionId, show, send);
    if (show.form !== "video" || !browser.films) return pictures(send);
    const open = (url: string) => openIn(browser, { url, hidden: true });
    const video = (send: SendPicture, onEnd: () => void) =>
      browser.id === OWN_ENGINE
        ? new OwnCast(process, sessionId, show, send, onEnd)
        : new RecordedCast(process, targetId, show, { open, send, onEnd });
    return new VideoCast(send, pictures, video);
  }

  #hear(browser: Running, event: BrowserEvent): void {
    const { process } = browser;
    const { method, params, sessionId } = event;
    for (const { page } of this.#pages.values()) if (page.browser === browser && page.cast?.hear(event)) return;
    if (sessionId === undefined) {
      if (method === "Veynode.windowClosed") {
        this.#hasWindow = false;
        this.#rest(browser.id);
      } else if (method === "Veynode.windowWanted") void this.openWindow().catch(console.error);
      else if (method === "Target.targetCreated") this.#sendAway(browser, params.targetInfo as Target);
      else if (method === "Target.targetDestroyed")
        this.#ended(browser, params.targetId as string, "The page has ended");
      else if (method === "Target.targetCrashed")
        this.#ended(browser, params.targetId as string, "The page has crashed");
      return;
    }
    const { tab, page } = this.#pages.get(sessionId) ?? {};
    if (!tab || !page) return;
    if (method === "Security.certificateError") {
      const { eventId, requestURL } = params as { eventId: number; requestURL: string };
      // As a dev server has it that made its own.
      const action = isLocalAddress(requestURL) ? "continue" : "cancel";
      void process.send("Security.handleCertificateError", { eventId, action }, sessionId).catch(() => {});
    } else if (tab.viewer) tab.viewer.send(WEB.text, encoder.encode(JSON.stringify({ method, params })));
    // The page would wait for ever.
    else if (method === "Page.javascriptDialogOpening")
      void process.send("Page.handleJavaScriptDialog", { accept: false }, sessionId).catch(() => {});
  }

  /** Who watches hears of a window that a page wants (`Page.windowOpen`), and opens a tab for it. */
  #sendAway(browser: Running, target: Target): void {
    const { targetId, type } = target;
    if (type !== "page" || browser.known.has(targetId)) return;
    if (browser.opening > 0) return void setTimeout(() => this.#sendAway(browser, target), 50);
    void browser.process.send("Target.closeTarget", { targetId }).catch(() => {});
  }

  /** It has closed itself, or its program broke down. */
  #ended(browser: Running, targetId: string, why: string): void {
    for (const { tab, page } of this.#pages.values()) {
      if (page.browser !== browser || page.targetId !== targetId) continue;
      this.#endPage(tab);
      tab.viewer?.closed(false, why);
      tab.viewer = undefined;
    }
  }

  #endPage(tab: Tab): void {
    const { page } = tab;
    tab.page = undefined;
    page
      ?.then(async ({ browser, targetId, sessionId, cast }) => {
        this.#pages.delete(sessionId);
        this.#rest(browser.id);
        void cast?.end();
        await browser.process.send("Target.closeTarget", { targetId });
      })
      .catch(() => {});
  }

  /** There is something for it to do. */
  #keep(id: string): void {
    clearTimeout(this.#idle.get(id));
    this.#idle.delete(id);
  }

  #rest(id: string): void {
    this.#keep(id);
    const isBusy = [...this.#pages.values()].some(({ page }) => page.browser.id === id);
    if (isBusy || (id === OWN_ENGINE && this.#hasWindow)) return;
    this.#idle.set(
      id,
      setTimeout(() => void this.#endBrowser(id), IDLE_MS),
    );
  }

  /** `after`: what is to be done before it can start again. */
  #endBrowser(id: string, after: () => void = () => {}): Promise<void> {
    this.#keep(id);
    const running = this.#browsers.get(id);
    this.#browsers.delete(id);
    const ended = Promise.all([running?.then(({ process }) => process.end()).catch(() => {}), this.#ending.get(id)]);
    const through = ended.then(after);
    this.#ending.set(
      id,
      through.catch(() => {}),
    );
    return through;
  }

  /** The browser with this id, started if it does not run. */
  #browser(id: string): Promise<Running> {
    const there = this.#browsers.get(id);
    if (there) return there;
    const starting = this.#startBrowser(id, () => {
      // Another one may run by now.
      if (this.#browsers.get(id) === starting) this.#browsers.delete(id);
    });
    this.#browsers.set(id, starting);
    starting.catch(() => void (this.#browsers.get(id) === starting && this.#browsers.delete(id)));
    return starting;
  }

  async #startBrowser(id: string, onEnd: () => void): Promise<Running> {
    await this.#ending.get(id);
    const profile = this.#profile(id);
    mkdirSync(profile, { recursive: true, mode: 0o700 });
    const isOwn = id === OWN_ENGINE;
    // It would open the pages again that were open when it ended, and nobody would know of them.
    if (!isOwn) rmSync(join(profile, "Default", "Sessions"), { recursive: true, force: true });
    const { program, command: opens } = this.#options;
    const command = isOwn ? this.#own.command(opens) : headless(id, program);
    if (!command) throw new Error("This browser is not installed any more");
    const process = new BrowserProcess(
      [...command, `--user-data-dir=${profile}`],
      (event) => this.#hear(running, event),
      () => {
        onEnd();
        if (isOwn) this.#hasWindow = false;
        for (const [sessionId, { tab, page }] of this.#pages) {
          if (page.browser !== running) continue;
          this.#pages.delete(sessionId);
          tab.page = undefined;
          tab.viewer?.closed(false, "The browser has ended");
          tab.viewer = undefined;
        }
      },
    );
    const running: Running = { id, process, known: new Set(), opening: 0, films: true };
    await process.start();
    if (isOwn) return running;
    await loadRecorder(process, program).catch(() => void (running.films = false));
    await process.send("Target.setDiscoverTargets", { discover: true });
    await process.send("Browser.setDownloadBehavior", { behavior: "deny" });
    return running;
  }

  #profile(id: string): string {
    return join(this.#options.home, "web", id);
  }
}

/** Opens a page there that is not taken for one that another page has opened. */
async function openIn(browser: Running, how: Fields): Promise<string> {
  browser.opening++;
  try {
    const { targetId } = (await browser.process.send("Target.createTarget", how)) as { targetId: string };
    browser.known.add(targetId);
    return targetId;
  } finally {
    browser.opening--;
  }
}

async function attach({ id, process }: Running, targetId: string): Promise<string> {
  const { sessionId } = (await process.send("Target.attachToTarget", { targetId, flatten: true })) as {
    sessionId: string;
  };
  // Veynode's own does this by itself.
  if (id !== OWN_ENGINE) {
    await process.send("Security.enable", {}, sessionId);
    await process.send("Security.setOverrideCertificateErrors", { override: true }, sessionId);
  }
  return sessionId;
}

const nameOf = (engine: string): string =>
  engine === OWN_ENGINE ? "Veynode" : (foundBrowsers().find(({ id }) => id === engine)?.name ?? engine);

/** Starts a browser of the person's without a window, and with nothing of what they have in it. `records`: with what. */
function headless(id: string, records: string): string[] | undefined {
  const browser = foundBrowsers().find((one) => one.id === id);
  return (
    browser && [
      ...[browser.program, "--headless=new", "--remote-debugging-pipe", "--no-startup-window"],
      ...["--no-first-run", "--no-default-browser-check", "--disable-default-apps"],
      // Two px of a picture for each of the page's: what one asks for later does not make the pictures any sharper.
      ...["--force-device-scale-factor=2", "--mute-audio", "--disable-sync"],
      ...recorderSwitches(records),
    ]
  );
}
