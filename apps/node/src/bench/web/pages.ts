import {
  engineOf,
  isLocalAddress,
  isOfSite,
  OWN_ENGINE,
  phoneAgent,
  type Results,
  tabOf,
  WEB,
  type WebConfig,
  type WebEngines,
  type WebLogin,
  type WebPointer,
  type WebPopup,
  type WebShow,
} from "@veynode/protocol";
import { plainText } from "@veynode/protocol/printed";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { hasDesktop } from "../displays";
import type { Watching } from "../terminal";
import { type Dialog, Hand, type Held } from "./act";
import { type Cast, OwnCast, PictureCast, type SendPicture, VideoCast } from "./casts";
import { type BrowserEvent, BrowserProcess, type Fields } from "./cdp";
import { OwnBrowser } from "./electron";
import { foundBrowsers } from "./engines";
import { CRASHED, Hangs, Look, type PageSize } from "./look";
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
/** What an agent that looks at a page has to know of it: why it answers nothing now, and what it asks if that is why. */
type State = { stopped?: string | undefined; dialog?: Dialog | undefined };
/** A page that runs in a browser of this node's. */
type Page = State & {
  browser: Running;
  targetId: string;
  sessionId: string;
  /** The size it was given last, as `Emulation.setDeviceMetricsOverride` has it. */
  size: Fields;
  /** What shows it to who watches. Without one nobody does. */
  cast?: Cast | undefined;
  /** That is being started or stopped, until this is through. */
  turn: Promise<void>;
  /** The site asks for a name and a password, and waits, also when who watches is away for a moment. */
  login?: WebLogin | undefined;
};
type Target = { targetId: string; type: string };
/** `opener`: the page that has opened it. */
type Popup = { targetId: string; opener: string; width: number; height: number };
type Tab = {
  viewer?: Viewer | undefined;
  page?: Promise<Page> | undefined;
  /** It is in Veynode's own window, as the webview with this id. One of an earlier version did not say which. */
  here?: (State & { id: number | undefined }) | undefined;
  /** It is being shown to somebody, until this is through. */
  showing?: Promise<void> | undefined;
  rest?: Timer | undefined;
  /** When the person last pressed, scrolled or wrote something in it. */
  usedAt?: number;
  /** An agent does something in it now. */
  isActedOn?: boolean;
  /** Where its hand was last. */
  hand?: Held["last"];
  /** It is a small window that the page of this tab has opened. */
  popup?: { of: Tab; told: WebPopup };
};

/** A page nobody looks at goes on for so long: what is written in its forms is still there. */
const REST_MS = 5 * 60_000;
/** A browser without a page is ended after this. */
const IDLE_MS = 30_000;
/** An agent waits so long for the page of a tab, also when its browser has to start. */
const PLACE_MS = 25_000;
/** A browser has the size of a page wrong some 20 ms after a key, and later when it is busy. */
const RESIZED_MS = 100;
/** Of a page until who watches it gives it theirs. */
const USUAL: PageSize = { width: 1280, height: 800, mobile: false };

const GONE = "The page was closed";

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
  /** By the session that the browser knows it as. `isOver`: another one takes its place. */
  readonly #pages = new Map<string, { tab: Tab; page: Page; isOver?: boolean }>();
  /** By their sessions too. */
  readonly #looks = new Map<string, Look>();
  #hasWindow = false;
  #config: () => WebConfig = () => ({ engine: "", closedToAgents: [] });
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

  /** The sites that may know who the person is. Only Veynode's own browser can say that. */
  async sites(): Promise<string[]> {
    // Without what the pages have kept there is none, and nothing has to start for that.
    if (!this.#own.told.isInstalled || !existsSync(join(this.#profile(OWN_ENGINE), "Partitions"))) return [];
    const { sites } = await this.#ofOwn("Veynode.sites");
    return sites as string[];
  }

  async signOut(site: string): Promise<void> {
    await this.#ofOwn("Veynode.signOut", { site });
  }

  async #ofOwn(method: string, params: Fields = {}): Promise<Fields> {
    const { process } = await this.#browser(OWN_ENGINE);
    try {
      return await process.send(method, params);
    } finally {
      this.#rest(OWN_ENGINE);
    }
  }

  /** The person has said that agents never get to see it. */
  isClosed(host: string): boolean {
    return this.#config().closedToAgents.some((site) => isOfSite(host, site));
  }

  /**
   * Shows the page of a tab, on a channel. `here`: who asks has it itself, so none runs for it in this node. `opened`
   * says when the page is there. A new one is empty: who watches it prepares it, and then sends it to its address.
   * `id`: which of the pages of Veynode's own window it is then.
   */
  open(tabId: string, here: boolean, viewer: Viewer, id?: number): { watching: Watching; opened: Promise<Opened> } {
    if (tabOf(tabId) !== tabId && !this.#tabs.has(tabId)) throw new Error("This window has closed");
    const tab: Tab = this.#tabs.get(tabId) ?? {};
    this.#tabs.set(tabId, tab);
    clearTimeout(tab.rest);
    const before = tab.viewer;
    tab.viewer = viewer;
    before?.closed(true);
    this.#leaveHere(tab);
    if (here) {
      this.#endPage(tab);
      tab.here = { id };
    }
    const isShown = () => tab.viewer === viewer;
    // One after another: who comes and goes fast, or while an agent looks, would get a page of their own.
    const opened = here
      ? Promise.resolve({ engine: nameOf(OWN_ENGINE) })
      : (tab.showing ?? Promise.resolve()).then(() => {
          if (this.#tabs.get(tabId) !== tab) throw new Error("This tab is closed");
          return this.#show(tab);
        });
    // One that goes on from before has told of these already.
    void opened.then(() => isShown() && this.#tellAgain(tab)).catch(() => {});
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
          this.#leaveHere(tab);
          void this.#command(tab, "Veynode.hide", {}).catch(() => {});
          // Nobody answers it any more, and the page would wait for ever.
          void this.#command(tab, "Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
          this.#restTab(tabId, tab);
        },
      },
    };
  }

  #tellAgain(tab: Tab): void {
    for (const { popup } of this.#tabs.values()) if (popup?.of === tab) tellOf(tab, "Veynode.popup", popup.told);
    void tab.page?.then(({ login }) => login && tellOf(tab, "Veynode.login", login));
  }

  #leaveHere(tab: Tab): void {
    if (tab.here) tab.here.stopped = GONE;
    tab.here = undefined;
  }

  /** Nobody looks at it now. */
  #restTab(tabId: string, tab: Tab): void {
    clearTimeout(tab.rest);
    if (this.#tabs.get(tabId) === tab) tab.rest = setTimeout(() => this.#drop(tabId), REST_MS);
  }

  /** Whether the page of a tab runs, here or in Veynode's own window. */
  isOpen(tabId: string): boolean {
    const { page, here } = this.#tabs.get(tabId) ?? {};
    return page !== undefined || here !== undefined;
  }

  /**
   * Has an agent look at the page of a tab, wherever that runs, and beside whoever watches it. One that nobody has
   * opened yet is opened for it at its address, and rests afterwards as one that somebody left.
   */
  async look<T>(tabId: string, url: string, does: (look: Look, state: State) => Promise<T>): Promise<T> {
    const tab: Tab = this.#tabs.get(tabId) ?? {};
    this.#tabs.set(tabId, tab);
    clearTimeout(tab.rest);
    let state: State | undefined;
    try {
      const at = await inTime(this.#placeOf(tab));
      state = at[2];
      return await this.#lookAt(...at, url, does);
    } catch (error) {
      // Somebody has just taken it to Veynode's window, or back from there: it is another one now.
      if (state?.stopped === GONE && this.#tabs.get(tabId) === tab && this.isOpen(tabId))
        return await this.look(tabId, url, does);
      // It would hang the next time too, and keep this computer busy till then.
      if (error instanceof Hangs && !tab.viewer) this.#endPage(tab);
      throw error;
    } finally {
      if (!tab.viewer) this.#restTab(tabId, tab);
    }
  }

  /**
   * The same for one that does something there, in whose name and color the person sees it. Nothing is done twice: when
   * the page is another one all at once, it ends there.
   */
  async act<T>(
    tabId: string,
    url: string,
    who: Pick<WebPointer, "name" | "color">,
    does: (look: Look, hand: Hand) => Promise<T>,
  ): Promise<T> {
    const tab: Tab = this.#tabs.get(tabId) ?? {};
    this.#tabs.set(tabId, tab);
    const show: Held["show"] = (pointer) => {
      const said = { method: "Veynode.pointer", params: { ...pointer, ...who } satisfies WebPointer };
      tab.viewer?.send(WEB.text, encoder.encode(JSON.stringify(said)));
      return tab.viewer !== undefined;
    };
    let isBegun = false;
    tab.isActedOn = true;
    try {
      return await this.look(tabId, url, async (look, state) => {
        if (isBegun) throw new Error("The page was opened anew somewhere else meanwhile: read_page says how it is now");
        isBegun = true;
        const held: Held = {
          show,
          dialog: () => state.dialog,
          usedAt: () => tab.usedAt ?? 0,
          pressed: () => void tab.page?.then(pressed, () => {}),
          get last() {
            return tab.hand;
          },
          set last(place) {
            tab.hand = place;
          },
        };
        return await does(look, new Hand(look, held));
      });
    } finally {
      tab.isActedOn = false;
    }
  }

  /** What the page of a tab asks with `alert` and the like, and waits for. */
  async asks(tabId: string): Promise<Dialog | undefined> {
    const { page, here } = this.#tabs.get(tabId) ?? {};
    return (here ?? (await page?.catch(() => undefined)))?.dialog;
  }

  /** Answers that. */
  async answer(tabId: string, accept: boolean, promptText?: string): Promise<void> {
    const { page, here } = this.#tabs.get(tabId) ?? {};
    const answer = { accept, ...(promptText !== undefined && { promptText }) };
    if (here) {
      const window = await this.#browsers.get(OWN_ENGINE);
      await window?.process.send("Veynode.answer", { targetId: String(here.id), ...answer });
    } else {
      const there = await page;
      await there?.browser.process.send("Page.handleJavaScriptDialog", answer, there.sessionId);
    }
    // It says so by itself too, but what comes next is not to wait for that.
    const state = here ?? (await page);
    if (state) state.stopped = state.dialog = undefined;
  }

  /** The same in a page of its own, which nobody sees and which ends with it: in the browser that has the tab's. */
  async lookApart<T>(tabId: string, url: string, size: PageSize, does: (look: Look) => Promise<T>): Promise<T> {
    const beside = this.#tabs.get(tabId);
    const there = await beside?.page?.catch(() => undefined);
    const tab: Tab = {};
    try {
      const page = await this.#begin(beside?.here ? OWN_ENGINE : (there?.browser.id ?? this.#engine()), tab, size);
      return await this.#lookAt(page.browser, page.targetId, page, url, does);
    } finally {
      this.#endPage(tab);
    }
  }

  /** Gets the page of a tab anew, if it is there. `may`: passes when that is allowed where the page is now. */
  async reload(tabId: string, url: string, may: (look: Look) => Promise<unknown>): Promise<void> {
    if (!this.isOpen(tabId)) return;
    const anew = async (look: Look) => {
      await may(look);
      await look.reload();
    };
    await this.look(tabId, url, anew).catch((error: unknown) => {
      if (!(error instanceof Hangs)) throw error;
      // It has ended, so the next one to look gets a new one.
      if (!this.isOpen(tabId)) return;
      throw new Error(`${error.message}. It cannot be loaded anew either: close_tab and open_tab bring another one`);
    });
  }

  /** The page of a tab for an agent: the one there is, or a new one. One after another with those who watch. */
  #placeOf(tab: Tab): Promise<[Running, targetId: string, State]> {
    const found = (tab.showing ?? Promise.resolve()).then(async (): Promise<[Running, string, State]> => {
      const { here } = tab;
      if (here) {
        const browser = await this.#browsers.get(OWN_ENGINE);
        if (here.id === undefined || !browser)
          throw new Error("This page is in Veynode's window, which has to be reloaded once: ask the person for it");
        return [browser, String(here.id), here];
      }
      const page = (await tab.page?.catch(() => undefined)) ?? (await this.#begin(this.#engine(), tab));
      return [page.browser, page.targetId, page];
    });
    tab.showing = found.then(
      () => {},
      () => {},
    );
    return found;
  }

  async #lookAt<T>(
    { process }: Running,
    targetId: string,
    state: State,
    url: string,
    does: (look: Look, state: State) => Promise<T>,
  ): Promise<T> {
    const { sessionId } = (await process.send("Target.attachToTarget", { targetId, flatten: true })) as {
      sessionId: string;
    };
    const look = new Look(process, sessionId, () => state.stopped);
    this.#looks.set(sessionId, look);
    try {
      await look.begin(url);
      return await does(look, state);
    } finally {
      this.#looks.delete(sessionId);
      void process.send("Target.detachFromTarget", { sessionId }).catch(() => {});
    }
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

  #engine(): string {
    const engine = engineOf(this.engines, this.#config());
    if (engine === undefined) throw new Error("There is no browser on this computer yet");
    return engine;
  }

  /** The page of a tab for who watches it now: the one there is, or a new one. */
  async #show(tab: Tab): Promise<Opened> {
    const engine = this.#engine();
    const there = await tab.page?.catch(() => undefined);
    if (there && there.browser.id !== engine) this.#endPage(tab);
    else if (there && tab.page) {
      if (await this.#attachAnew(tab, there)) return shownIn(engine);
      this.#endPage(tab);
    }
    // What has opened it would not know another one.
    if (tab.popup) throw new Error("This window has closed");
    await this.#begin(engine, tab);
    return shownIn(engine);
  }

  #begin(engine: string, tab: Tab, size?: PageSize): Promise<Page> {
    const page = this.#start(engine, tab, size);
    tab.page = page;
    page.catch(() => void (tab.page === page && (tab.page = undefined)));
    return page;
  }

  /** In a session of its own, who comes hears once more what there is, such as what is in the console. */
  async #attachAnew(tab: Tab, page: Page): Promise<boolean> {
    const { browser, sessionId, targetId } = page;
    const send = (method: string, params: Fields, to?: string) =>
      browser.process.send(method, params, to).catch(() => {});
    // Who comes would not hear of the question that stands there, nor of one that the page asks right after it.
    this.#pages.set(sessionId, { tab, page, isOver: true });
    await send("Page.handleJavaScriptDialog", { accept: false }, sessionId);
    page.stopped = page.dialog = undefined;
    // It is in the form and the size of who watched before.
    await this.#picture(tab, page, undefined);
    try {
      page.sessionId = await attach(browser, targetId);
    } catch {
      // It has ended meanwhile.
      return false;
    }
    this.#pages.set(page.sessionId, { tab, page });
    // What it asks from here on the new one hears, before the old one is gone.
    void send("Page.enable", {}, page.sessionId);
    await send("Target.detachFromTarget", { sessionId });
    this.#pages.delete(sessionId);
    // It has lost that with the session before. Nobody waits for it here: a page that hangs does not take it.
    sizeAgain(page);
    return true;
  }

  async #start(engine: string, tab: Tab, size = USUAL): Promise<Page> {
    const browser = await this.#browser(engine);
    this.#keep(engine);
    // In a window of its own: one that shares it with another page gets the size of that window now and then.
    const targetId = await openIn(browser, { url: "about:blank", newWindow: true });
    const sessionId = await attach(browser, targetId);
    const page: Page = { browser, targetId, sessionId, size: {}, turn: Promise.resolve() };
    this.#pages.set(sessionId, { tab, page });
    page.size = await shape(browser.process, sessionId, size);
    return page;
  }

  /** What who watches a page asks of it. */
  async #command(tab: Tab, method: string, params: Fields): Promise<Fields> {
    const page = await tab.page;
    if (!page) throw new Error("This page is not open any more");
    // These are for all of the browser, and not for one page.
    if (/^(Browser|Extensions|Target)\.|^Veynode\.(?!(drawn|show|hide|login)$)/.test(method))
      throw new Error("A page has no such command");
    if (method === "Emulation.setDeviceMetricsOverride") page.size = params;
    // Who only moves over it does nothing there.
    if (method.startsWith("Input.") && !(params.type === "mouseMoved" && !params.buttons)) tab.usedAt = Date.now();
    if (method === "Veynode.login") page.login = undefined;
    if (method === "Veynode.drawn") page.cast?.drawn(params.number as number);
    else if (method === "Veynode.show") await this.#picture(tab, page, params as WebShow);
    else if (method === "Veynode.hide") await this.#picture(tab, page, undefined);
    else {
      const done = await page.browser.process.send(method, params, page.sessionId);
      if (method === "Input.dispatchKeyEvent" && !params.text) pressed(page);
      return done;
    }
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
    if (sessionId !== undefined) this.#looks.get(sessionId)?.hear(event);
    for (const { page } of this.#pages.values()) if (page.browser === browser && page.cast?.hear(event)) return;
    if (sessionId === undefined) {
      if (method === "Veynode.windowClosed") {
        this.#hasWindow = false;
        this.#rest(browser.id);
      } else if (method === "Veynode.windowWanted") void this.openWindow().catch(console.error);
      else if (method === "Veynode.popup") void this.#popup(browser, params as Popup);
      else if (method === "Veynode.login") this.#login(browser, params as WebLogin & { targetId: string });
      else if (method === "Target.targetCreated") this.#sendAway(browser, params.targetInfo as Target);
      else if (method === "Target.targetDestroyed")
        this.#ended(browser, params.targetId as string, "The page has ended");
      else if (method === "Target.targetCrashed") this.#ended(browser, params.targetId as string, CRASHED);
      // Of one in the window: its own events go to the app there.
      else
        for (const tab of this.#tabs.values()) {
          if (!tab.here || String(tab.here.id) !== params.targetId) continue;
          if (method === "Veynode.used") tab.usedAt = Date.now();
          else ask(tab.here, event);
        }
      return;
    }
    const { tab, page, isOver } = this.#pages.get(sessionId) ?? {};
    if (!tab || !page) return;
    const answer = (accept: boolean) =>
      void process.send("Page.handleJavaScriptDialog", { accept }, sessionId).catch(() => {});
    if (isOver) return void (method === "Page.javascriptDialogOpening" && answer(false));
    /** Before it goes to another page, one that nobody watches is not asked, also when an agent leads it there. */
    const isAsked = tab.viewer !== undefined || (tab.isActedOn === true && params.type !== "beforeunload");
    if (isAsked || page.dialog) ask(page, event);
    if (method === "Security.certificateError") {
      const { eventId, requestURL } = params as { eventId: number; requestURL: string };
      // As a dev server has it that made its own.
      const action = isLocalAddress(requestURL) ? "continue" : "cancel";
      void process.send("Security.handleCertificateError", { eventId, action }, sessionId).catch(() => {});
    } else if (tab.viewer) tab.viewer.send(WEB.text, encoder.encode(JSON.stringify({ method, params })));
    // The page would wait for ever. When it goes, what was written there goes too, as in Veynode's own browser.
    else if (method === "Page.javascriptDialogOpening" && !isAsked) answer(params.type === "beforeunload");
  }

  /** A page has opened a small window, for who watches that. */
  async #popup(browser: Running, { targetId, opener, width, height }: Popup): Promise<void> {
    const of = this.#pageOf(browser, opener)?.tab;
    const [tabId] = [...this.#tabs].find(([, tab]) => tab === of) ?? [];
    if (!of?.viewer || tabId === undefined)
      return void browser.process.send("Target.closeTarget", { targetId }).catch(() => {});
    const told = { id: `${tabOf(tabId)}/${targetId}`, width, height };
    const tab: Tab = { popup: { of, told } };
    this.#tabs.set(told.id, tab);
    const size = { width, height, deviceScaleFactor: 0, mobile: false };
    tab.page = attach(browser, targetId).then((sessionId) => {
      const page: Page = { browser, targetId, sessionId, size, turn: Promise.resolve() };
      this.#pages.set(sessionId, { tab, page });
      return page;
    });
    try {
      await tab.page;
      tellOf(of, "Veynode.popup", told);
    } catch {
      // It has closed itself already.
      this.#drop(told.id);
    }
  }

  #pageOf(browser: Running, targetId: string): { tab: Tab; page: Page } | undefined {
    return [...this.#pages.values()].find(({ page }) => page.browser === browser && page.targetId === targetId);
  }

  #login(browser: Running, { targetId, id, site }: WebLogin & { targetId: string }): void {
    const { tab, page } = this.#pageOf(browser, targetId) ?? {};
    if (!page || !tab?.viewer) return void browser.process.send("Veynode.login", { id }).catch(() => {});
    page.login = { id, site };
    tellOf(tab, "Veynode.login", page.login);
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
      page.stopped = why;
      this.#endPage(tab);
      tab.viewer?.closed(false, why);
      tab.viewer = undefined;
      if (tab.popup) this.#tabs.delete(tab.popup.told.id);
    }
  }

  #endPage(tab: Tab): void {
    const { page } = tab;
    tab.page = undefined;
    for (const [id, { popup, viewer }] of this.#tabs) {
      if (popup?.of !== tab) continue;
      viewer?.closed(false, GONE);
      this.#drop(id);
    }
    page
      ?.then(async (page) => {
        const { browser, targetId, sessionId, cast } = page;
        page.stopped ??= GONE;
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
          page.stopped = "The browser has ended";
          tab.page = undefined;
          tab.viewer?.closed(false, "The browser has ended");
          tab.viewer = undefined;
          if (tab.popup) this.#tabs.delete(tab.popup.told.id);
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

/**
 * Gives a new page the form that the app has for a phone, or for a window: without one it is tiny in a browser without
 * windows. The size it has then.
 */
async function shape(
  process: BrowserProcess,
  sessionId: string,
  { width, height, mobile, isDark }: PageSize,
): Promise<Fields> {
  const send = (method: string, params: Fields = {}) => process.send(method, params, sessionId);
  // So that somebody hears what it asks: nobody answers that, and it would wait for ever.
  await send("Page.enable");
  const size = { width, height, deviceScaleFactor: 0, mobile };
  await send("Emulation.setDeviceMetricsOverride", size);
  if (isDark !== undefined) {
    const features = [{ name: "prefers-color-scheme", value: isDark ? "dark" : "light" }];
    await send("Emulation.setEmulatedMedia", { features });
  }
  if (!mobile) return size;
  const { product } = await process.send("Browser.getVersion");
  const [, version = ""] = /\/(\d+)/.exec(product as string) ?? [];
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Emulation.setUserAgentOverride", { ...phoneAgent(version, width) });
  return size;
}

const sizeAgain = ({ browser, sessionId, size }: Page): void =>
  void browser.process.send("Emulation.setDeviceMetricsOverride", size, sessionId).catch(() => {});

/**
 * After some keys, such as Escape, an installed browser draws a page as large as its window, and the page itself hears
 * nothing of it. That is a moment after its answer, so it is told the size once more a little later.
 */
const pressed = (page: Page): void => void setTimeout(() => sizeAgain(page), RESIZED_MS);

/** The rest of what is asked of a page has a limit of its own. */
async function inTime<T>(place: Promise<T>): Promise<T> {
  const late = Promise.withResolvers<never>();
  const timer = setTimeout(() => late.reject(new Error("The browser of this tab does not answer")), PLACE_MS);
  return await Promise.race([place, late.promise]).finally(() => clearTimeout(timer));
}

/** What the page asks the person with `alert` and the like, until they have answered. */
function ask(state: State, { method, params }: BrowserEvent): void {
  if (method === "Page.javascriptDialogOpening") {
    const { type, message, url } = params as { type: string; message: string; url: string };
    const words = plainText(message.replace(/\s+/g, " ").slice(0, 200));
    // Nobody has asked the person yet whether an agent may see what is on another site.
    const what = isLocalAddress(url) && words ? `${type}: ${words}` : type;
    state.stopped = `The page asks the person something (${what}), and waits for that`;
    state.dialog = { type, message: words, url };
  } else if (method === "Page.javascriptDialogClosed") state.stopped = state.dialog = undefined;
}

const tellOf = ({ viewer }: Tab, method: string, params: object): void =>
  viewer?.send(WEB.text, encoder.encode(JSON.stringify({ method, params })));

const shownIn = (engine: string): Opened => ({ engine: nameOf(engine), popups: engine === OWN_ENGINE });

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
