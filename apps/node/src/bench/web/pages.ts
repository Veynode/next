import {
  engineOf,
  HAS_WORK,
  isLocalAddress,
  isOfSite,
  isSmallWindow,
  LENT,
  type Notice,
  OWN_ENGINE,
  PAGE_RESTS_MS,
  phoneAgent,
  type Results,
  tabOf,
  WEB,
  type WebConfig,
  type WebEngines,
  type WebLink,
  type WebListen,
  type WebLogin,
  type WebLoginAnswer,
  type WebPointer,
  type WebPopup,
  type WebShow,
  type WindowSaid,
  YOURS_ENGINE,
  yoursOf,
} from "@veynode/protocol";
import { beginning, isRead, plainText } from "@veynode/protocol/printed";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";

import { removeFolder } from "../../store/held";
import { hasDesktop } from "../displays";
import type { Watching } from "../terminal";
import { allowing, NotAllowed } from "./allow";
import { PageFiles } from "./page-files";
import { type Dialog, Hand, type Held } from "./act";
import { develop, Film, type Filmed, type FilmRights } from "./film";
import { type FilmMaker, filmPage } from "./film-page";
import { type Cast, OwnCast, PictureCast, type SendPicture, VideoCast } from "./casts";
import { type BrowserEvent, type BrowserLink, BrowserProcess, type Fields } from "./cdp";
import { AgentBrowser, type AgentBrowserProgram, type Reached } from "./agent-browser";
import { OwnBrowser } from "./electron";
import { type FoundBrowser, foundBrowsers } from "./engines";
import { agentOf } from "./headless";
import { CRASHED, Hangs, Look, type PageSize } from "./look";
import { Names } from "./names";
import { loadRecorder, RecordedCast, recorderSwitches } from "./recorder";
import { NotLinked, YourBrowser } from "./yours";

/** Who shows the page of a tab. */
export type Viewer = {
  send: SendPicture;
  /** It is not on its channel any more. */
  closed: (taken: boolean, why?: string) => void;
};
type Opened = Results["web/open"];
type Running = {
  id: string;
  process: BrowserLink;
  /** The pages that this node has opened in it. */
  known: Set<string>;
  /** Pages that are being opened: they are heard of before the answer says which they are. */
  opening: number;
  /** Whether it makes a video of a page. */
  films: boolean;
  /** What it calls itself, where it would say that it has no window. */
  names?: Names;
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
  /** What it was told to say of the device last, as `Emulation.setUserAgentOverride` has it. */
  agent?: Fields;
  /** What shows it to who watches. Without one nobody does. */
  cast?: Cast | undefined;
  /** Begins that once more. */
  showAgain?: () => Promise<void>;
  /** How they hear it. */
  form?: WebListen["form"];
  /** So many parts of the sound are on their way to them. */
  unheard: number;
  /** That is being started or stopped, until this is through. */
  turn: Promise<void>;
  /** It draws nothing: see `drawing`. `isDrawingAnew`: that is changing just now, which a busy page takes its time for. */
  isAtRest?: boolean;
  isDrawingAnew?: boolean;
  /** The site asks for a name and a password, and waits, also when who watches is away for a moment. */
  login?: WebLogin | undefined;
  /** What waits for that in an installed browser, which knows no `Veynode.login`: a request that it has stopped. */
  stoppedRequest?: string | undefined;
};
type Target = { targetId: string; type: string; openerId?: string };
/** `opener`: the page that has opened it. */
type Popup = { targetId: string; opener: string; width: number; height: number };
/** How a browser says it of a download. */
type Progress = {
  guid: string;
  receivedBytes: number;
  totalBytes: number;
  state: "inProgress" | "completed" | "canceled";
};
type Tab = {
  viewer?: Viewer | undefined;
  page?: Promise<Page> | undefined;
  /** The browser of that. */
  engine?: string;
  /** The tab in the person's own browser that it had last, which goes on there. */
  left?: string | undefined;
  /** It is in Veynode's own window, as the webview with this id. One of an earlier version did not say which. */
  here?: (State & { id: number | undefined }) | undefined;
  /** It is being shown to somebody, until this is through. */
  showing?: Promise<void> | undefined;
  rest?: Timer | undefined;
  /** Who watches it does not look now: another tab of their browser is in front. */
  isHidden?: boolean;
  /** When the person last pressed, scrolled or wrote something in it. */
  usedAt?: number;
  /** So many agents do something in it now: those of more than one chat can. */
  hands?: number;
  /** So many need it to be drawn, though nobody may watch it. */
  uses?: number;
  /** It is only for a look of an agent, and nobody sees it. */
  isApart?: boolean;
  /** An agent makes a video of it now. */
  film?: Film | undefined;
  /** Where its hand was last. */
  hand?: Held["last"];
  /** It is a small window that the page of this tab has opened. */
  popup?: { of: Tab; told: WebPopup };
};

/** An agent thinks between two looks at a page, and what it did last goes on there meanwhile. */
const USED_MS = 30_000;
/** A browser without a page is ended after this. */
const IDLE_MS = 30_000;
/** After a notification it stays for longer: only while it runs does a press lead to the chat. */
const NOTICE_MS = 60 * 60_000;
/** An agent waits so long for the page of a tab, also when its browser has to start. */
const PLACE_MS = 25_000;
/** A browser has the size of a page wrong some 20 ms after a key, and later when it is busy. */
const RESIZED_MS = 100;
/** The small windows that one page may have open in an installed browser. More than a few at once is no sign-in. */
const MOST_POPUPS = 4;
/** A second of sound. */
const MOST_UNHEARD = 50;
/** Says to each document of a page that nobody watches it any more, also to one that comes later. */
const LEAVES = { source: `globalThis.${LENT}?.leave()`, runImmediately: true };
/** A page that hangs never says that it has heard so, nor that it draws or does not. */
const LEAVE_MS = 1000;
/** What a page opens there is there a moment after it says so. */
const OPENED = { tries: 20, ms: 50 };
/** Of a page until who watches it gives it theirs. */
const USUAL: PageSize = { width: 1280, height: 800, mobile: false };

const GONE = "The page was closed";
const RESTED = "The page was closed, as nobody looked at it for a while";
const isYours = (engine: string | undefined): boolean => engine?.startsWith(YOURS_ENGINE) === true;
/** An installed browser that was started for Veynode alone. */
const isEmpty = (engine: string): boolean => engine !== OWN_ENGINE && !isYours(engine);
/** A page may open a window some time after it was pressed: browsers let it do so for as long. */
const PRESSED_MS = 5_000;
/** The cookies of all that the person is signed in to there are nobody's to ask for, and none of it is to be lost. */
const NOT_OF_YOURS = /^(Storage|Fetch|CacheStorage)\.|^Network\.(\w*Cookies?|clearBrowserCache)$/;

/** A site wants a name and a password, and nobody was there whom the browser could ask. */
const NO_LOGIN = "net::ERR_INVALID_AUTH_CREDENTIALS";
/** Has it ask us instead, for pages and what is in their frames. */
const LOGINS = { handleAuthRequests: true, patterns: [{ urlPattern: "*", resourceType: "Document" }] };

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type WebOptions = {
  /** The node's folder. What the browsers keep of the pages is in there. */
  home: string;
  /** The folder for Veynode's own browser, which all nodes of this computer share. */
  own: string;
  /** The folder with what that one runs: see main/window/. */
  program: string;
  /** What the app has as its icon on a Mac, where that is not in there. */
  icon?: string | undefined;
  /** What opens the window when the person starts it from the Dock. */
  command?: string[] | undefined;
  /** Where the person's apps are, if the window is to be one of them. */
  apps?: string | undefined;
  /** On a Mac: what starts Veynode's own browser so that macOS asks the person in its name (main/alone.ts). */
  alone?: string[] | undefined;
  /** The program agent-browser, by which agents do all there is in a page. */
  agentBrowser?: AgentBrowserProgram | undefined;
  /** The address of the web app, which the window shows. */
  page: string;
  /** The browsers that are installed, where a test has its own. */
  found?: () => FoundBrowser[];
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
  /** The browsers that take no extension: they have only pictures of a page, and none of its sound. */
  readonly #noRecorder = new Set<string>();
  /** By their sessions too. */
  readonly #looks = new Map<string, Pick<Look, "hear">>();
  readonly agentBrowser: AgentBrowser | undefined;
  readonly #files: PageFiles;
  #logins = 0;
  /** Linux did not let its own browser start. */
  #isBlocked = false;
  #hasWindow = false;
  /** When it last showed a notification. */
  #notifiedAt = -Infinity;
  /** The window has come, or gone. */
  onWindow: (() => void) | undefined;
  /** Of its own browser, as long as that runs. */
  #ownPid: number | undefined;
  /** How it stands with the person's own browser, and what gives up on it while it asks them. */
  #link: WebLink | undefined;
  #linking: AbortController | undefined;
  /** The last browser of the person that was to be connected. */
  #linkedTo: string | undefined;
  #hasTab: (tabId: string) => boolean = () => true;
  #isAwaited: (tabId: string) => boolean = () => false;
  #config: () => WebConfig = () => ({ engine: "", closedToAgents: [] });
  #onChange: () => void = () => {};

  constructor(options: WebOptions) {
    this.#options = options;
    this.#files = new PageFiles(join(options.home, "web-files"));
    this.agentBrowser = options.agentBrowser && new AgentBrowser(options.agentBrowser);
    this.#own = new OwnBrowser(options.own, options.program, () => this.#onChange(), options.apps, options.icon);
  }

  /**
   * `onChange`: `engines` says something else. `hasTab`: whether a tab is still there, beside any session. `isAwaited`:
   * the person comes back to its page, as from their mail with a code, so it goes on however long nobody looks at it.
   */
  begin(
    config: () => WebConfig,
    onChange: () => void,
    hasTab: (tabId: string) => boolean,
    isAwaited: (tabId: string) => boolean = () => false,
  ): void {
    this.#config = config;
    this.#onChange = onChange;
    this.#hasTab = hasTab;
    this.#isAwaited = isAwaited;
  }

  #found(): FoundBrowser[] {
    return (this.#options.found ?? foundBrowsers)();
  }

  get engines(): WebEngines {
    const found = this.#found().map(({ id, name, onlyYours }) => ({ id, name, onlyYours }));
    const link = yoursOf({ found }, this.#config()) && this.#link;
    const own = { ...this.#own.told, ...(this.#isBlocked && { isBlocked: true }) };
    return { found, own, ...(link && { link }) };
  }

  /** What the person runs as root on this computer, once, so that its own browser may start. */
  get allowing(): string {
    const [program] = this.#own.command() ?? [];
    if (program === undefined) throw new Error("This browser is not installed any more");
    return allowing(realpathSync(program), process.getuid?.() ?? 0);
  }

  /** Connects with the person's own browser, if that is chosen, or ends it. Their tabs there stay. */
  async link(on: boolean): Promise<void> {
    const engine = this.#engine();
    if (on && isYours(engine)) await this.#browser(engine);
    if (!on) await this.#unlink();
  }

  /** Another one may be chosen now. */
  async configChanged(): Promise<void> {
    const id = yoursOf(this.engines, this.#config()) && this.#config().engine;
    // How it stood with the one before says nothing of this one.
    if (id !== this.#linkedTo) this.#tellLink(undefined);
    await this.#unlink(id);
  }

  async #unlink(but?: string): Promise<void> {
    const ids = [...this.#browsers.keys()].filter((id) => isYours(id) && id !== but);
    await Promise.all(ids.map((id) => this.#endBrowser(id)));
  }

  #tellBlocked(isBlocked: boolean): void {
    if (this.#isBlocked === isBlocked) return;
    this.#isBlocked = isBlocked;
    this.#onChange();
  }

  #tellLink(link: WebLink | undefined): void {
    if (this.#link === link) return;
    this.#link = link;
    this.#onChange();
  }

  /** Whether the page of a tab is in the person's own browser, or will be. */
  isYours(tabId: string): boolean {
    const { here, page, engine } = this.#tabs.get(tabId) ?? {};
    if (here) return false;
    return page ? isYours(engine) : yoursOf(this.engines, this.#config()) !== undefined;
  }

  /** Also when nobody has asked for it: a new version comes by itself. */
  get isInstalling(): boolean {
    return this.#own.isInstalling;
  }

  /** One of an earlier version does, too: the new one comes while it runs. */
  async install(): Promise<void> {
    if (this.#own.program === undefined) await this.#own.install();
  }

  async uninstall(): Promise<void> {
    if (this.#hasWindow) throw new Error("Close Veynode's window on that computer first: it runs on this browser");
    await this.#endBrowser(OWN_ENGINE, () => this.#own.remove());
  }

  /** Forgets all that the pages have kept here: cookies, sign-ins, files. What is in the person's own browser stays. */
  async clear(): Promise<void> {
    for (const [tabId, { viewer, engine }] of this.#tabs) {
      if (isYours(engine)) continue;
      viewer?.closed(false, "Browsing data was cleared");
      this.#drop(tabId);
    }
    // The window goes on, so its browser forgets while it runs.
    if (this.#hasWindow) await (await this.#browsers.get(OWN_ENGINE))?.process.send("Veynode.clear");
    const ids = [...(this.#hasWindow ? [] : [OWN_ENGINE]), ...this.#found().map(({ id }) => id)];
    const forget = (id: string) => {
      // The app has something in there, too: where its window was, and what it keeps for itself.
      const kept = id === OWN_ENGINE ? join(this.#profile(id), "Partitions") : this.#profile(id);
      return removeFolder(kept);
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
    this.#goOn(tab);
    const before = tab.viewer;
    tab.viewer = viewer;
    tab.isHidden = false;
    before?.closed(true);
    this.#leaveHere(tab);
    if (here) {
      this.#endPage(tab);
      tab.here = { id };
    }
    const isShown = () => tab.viewer === viewer;
    // One after another: who comes and goes fast, or while an agent looks, would get a page of their own.
    const opened = here
      ? Promise.resolve(this.#shownIn(OWN_ENGINE))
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
          if (said.method === "Veynode.show" || said.method === "Veynode.hide") {
            tab.isHidden = said.method === "Veynode.hide";
            if (tab.isHidden) this.#restTab(tabId, tab);
            else this.#goOn(tab);
          }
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
          // For the next one who watches there is a session without it.
          void this.#command(tab, "Page.addScriptToEvaluateOnNewDocument", LEAVES).catch(() => {});
          if (isYours(tab.engine)) this.#giveBack(tab);
          this.#restTab(tabId, tab);
        },
      },
    };
  }

  #tellAgain(tab: Tab): void {
    for (const { popup } of this.#tabs.values()) if (popup?.of === tab) tellOf(tab, "Veynode.popup", popup.told);
    for (const download of this.#files.of(tab)) tellOf(tab, "Veynode.download", download);
    void tab.page?.then(({ login }) => login && tellOf(tab, "Veynode.login", login));
  }

  #leaveHere(tab: Tab): void {
    if (tab.here) tab.here.stopped = GONE;
    tab.here = undefined;
  }

  /** Nobody looks at it now. */
  #restTab(tabId: string, tab: Tab): void {
    this.#goOn(tab);
    if (this.#tabs.get(tabId) === tab) tab.rest = setTimeout(() => void this.#letGo(tabId, tab), PAGE_RESTS_MS);
  }
  #goOn(tab: Tab): void {
    clearTimeout(tab.rest);
    tab.rest = undefined;
  }

  /** The person may be at a page in their own browser by now: there it goes on, for as long as its tab is there. */
  async #letGo(tabId: string, tab: Tab): Promise<void> {
    const staysThere = isYours(tab.engine) && !tab.popup && this.#hasTab(tabId);
    const { rest } = tab;
    const goesOn = this.#isAwaited(tabOf(tabId)) || (!staysThere && this.#hasTab(tabId) && (await hasWork(tab)));
    // Somebody has come meanwhile, or an agent.
    if (tab.rest !== rest || this.#tabs.get(tabId) !== tab) return;
    if (goesOn) return this.#restTab(tabId, tab);
    tab.viewer?.closed(false, RESTED);
    tab.viewer = undefined;
    if (staysThere) this.#endPage(tab, true);
    else this.#drop(tabId);
  }

  /** The tab was closed for good, so its page is too, also where the person has it among their own. */
  gone(tabId: string): void {
    const tab = this.#tabs.get(tabId);
    if (!tab || this.#hasTab(tabId)) return;
    const { left, engine = "" } = tab;
    this.#drop(tabId);
    if (left === undefined) return;
    const running = this.#browsers.get(engine);
    running?.then(({ process }) => process.send(...closing(left))).catch(() => {});
  }

  /** In their own browser the person finds it as any other: not as wide as a phone, and it asks them for a file again. */
  #giveBack(tab: Tab): void {
    const given = (tab.showing ?? Promise.resolve()).then(async () => {
      const page = await tab.page;
      if (!page || tab.viewer) return;
      page.size = {};
      await this.#attachAnew(tab, page);
    });
    tab.showing = given.catch(() => {});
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
    this.#goOn(tab);
    const used = this.#use(tab);
    let state: State | undefined;
    try {
      const at = await inTime(this.#placeOf(tab), () =>
        this.#link === "asks" && isYours(this.#engine())
          ? `${this.#nameOf(this.#engine())} asks the person on this computer whether Veynode may connect. Tell them to allow it there, and try again then`
          : "The browser of this tab does not answer",
      );
      state = at[2];
      await this.#drawn(tab);
      return await this.#lookAt(...at, url, does);
    } catch (error) {
      // Somebody has just taken it to Veynode's window, or back from there: it is another one now.
      if (state?.stopped === GONE && this.#tabs.get(tabId) === tab && this.isOpen(tabId))
        return await this.look(tabId, url, does);
      // It would hang the next time too, and keep this computer busy till then.
      if (error instanceof Hangs && !tab.viewer) this.#endPage(tab);
      throw error;
    } finally {
      used();
      if (!tab.viewer || tab.isHidden) this.#restTab(tabId, tab);
    }
  }

  /**
   * The same for one that does something there, in whose name and color the person sees it. Nothing is done twice: when
   * the page is another one all at once, it ends there.
   */
  async act<T>(
    tabId: string,
    url: string,
    who: Pick<WebPointer, "name" | "color" | "agent">,
    does: (look: Look, hand: Hand) => Promise<T>,
  ): Promise<T> {
    const tab: Tab = this.#tabs.get(tabId) ?? {};
    this.#tabs.set(tabId, tab);
    const show: Held["show"] = (pointer) => {
      const said = { method: "Veynode.pointer", params: { ...pointer, ...who } satisfies WebPointer };
      tab.viewer?.send(WEB.text, encoder.encode(JSON.stringify(said)));
      tab.film?.point(pointer);
      return tab.viewer !== undefined || tab.film !== undefined;
    };
    let isBegun = false;
    tab.hands = (tab.hands ?? 0) + 1;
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
      tab.hands--;
    }
  }

  /** Has the page of a tab drawn from the next `#drawn` on, until a while after what this gives back is called. */
  #use(tab: Tab): () => void {
    tab.uses = (tab.uses ?? 0) + 1;
    return () => {
      const over = () => {
        tab.uses!--;
        void this.#drawn(tab);
      };
      setTimeout(over, USED_MS).unref();
    };
  }

  /** Has the page of a tab drawn as long as somebody needs that, after what else happens with its picture. */
  async #drawn(tab: Tab): Promise<void> {
    const page = await tab.page?.catch(() => undefined);
    // It is as it should be, and a picture that is just beginning may take long.
    if (!page || (tab.uses && !page.isAtRest && !page.isDrawingAnew)) return;
    page.turn = page.turn.then(() => this.#drawNow(tab, page));
    await page.turn;
  }

  /** One that moves would keep this computer busy for nobody. In their own browser the person has it before them. */
  async #drawNow(tab: Tab, page: Page): Promise<void> {
    const isAtRest = !page.cast && !tab.uses;
    // After two at once a page of Veynode's own browser could never be put to rest again.
    if (page.isDrawingAnew || isAtRest === (page.isAtRest ?? false) || isYours(page.browser.id)) return;
    // While it asks something it does not move, and would answer nothing.
    if (isAtRest && page.dialog) return;
    page.isDrawingAnew = true;
    const change = async () => {
      await drawing(page, !isAtRest).catch(() => {});
      page.isAtRest = isAtRest;
      page.isDrawingAnew = false;
      // Somebody may have come while it was busy, and a video of a page ends as it goes to rest.
      const next = () => (page.isAtRest && page.cast ? page.showAgain?.() : this.#drawNow(tab, page));
      page.turn = page.turn.then(next).catch(() => {});
    };
    await Promise.race([change(), Bun.sleep(LEAVE_MS)]);
  }

  /** The page of a tab that is open, for a program that speaks the DevTools protocol itself. `who`: whose pointer it has. */
  async reach(
    tabId: string,
    who: Pick<WebPointer, "name" | "color" | "agent">,
    hear: (event: BrowserEvent) => void,
  ): Promise<Reached> {
    const tab = this.#tabs.get(tabId);
    if (!tab) throw new Error(GONE);
    const [{ process, id }, targetId] = await this.#placeOf(tab);
    const own = new Set<string>();
    const sessions = new Set<string>();
    const add = (sessionId: string) => {
      sessions.add(sessionId);
      this.#looks.set(sessionId, listener);
    };
    const drop = (sessionId: string) => {
      sessions.delete(sessionId);
      this.#looks.delete(sessionId);
    };
    const listener = {
      hear: (event: BrowserEvent) => {
        // Of a frame that runs by itself, in a session within this one.
        if (event.method === "Target.attachedToTarget") add(event.params.sessionId as string);
        if (event.method === "Target.detachedFromTarget") drop(event.params.sessionId as string);
        hear(event);
      },
    };
    const point = ({ type, x, y }: Fields) => {
      if (type === "mouseWheel") return;
      const at = { x: Number(x), y: Number(y), by: "mouse" as const, isDown: type === "mousePressed", ms: 0 };
      const said = { method: "Veynode.pointer", params: { ...at, ...who } satisfies WebPointer };
      tab.viewer?.send(WEB.text, encoder.encode(JSON.stringify(said)));
      tab.film?.point(at);
    };
    return {
      targetId,
      isThere: async () =>
        this.#tabs.get(tabId) === tab && !process.isOver && (await this.#placeOf(tab))[1] === targetId,
      attach: async () => {
        const said = await process.send("Target.attachToTarget", { targetId, flatten: true });
        const sessionId = said.sessionId as string;
        own.add(sessionId);
        add(sessionId);
        return sessionId;
      },
      send: async (method, params, sessionId) => {
        if (!sessions.has(sessionId)) throw new Error("There is no such session");
        if (isYours(id) && NOT_OF_YOURS.test(method)) throw new Error("This is not for the person's own browser");
        if (method === "Input.dispatchMouseEvent") point(params);
        return await process.send(method, params, sessionId);
      },
      leave: () => {
        for (const sessionId of [...sessions]) drop(sessionId);
        for (const sessionId of own) void process.send("Target.detachFromTarget", { sessionId }).catch(() => {});
        own.clear();
      },
    };
  }

  /** Begins to film the page of a tab that is open, for its agent. One at a time. `rights`: what may be in it. */
  async film(tabId: string, url: string, rights: FilmRights): Promise<Film> {
    const tab = this.#tabs.get(tabId);
    if (!tab) throw new Error(GONE);
    const [{ process }, targetId, state] = await this.#placeOf(tab);
    const { sessionId } = (await process.send("Target.attachToTarget", { targetId, flatten: true })) as {
      sessionId: string;
    };
    // Nobody may watch it, and it would rest.
    const leave = this.#use(tab);
    await this.#drawn(tab);
    const film: Film = new Film(new Look(process, sessionId, () => state.stopped), rights, () => {
      leave();
      if (tab.film === film) tab.film = undefined;
      this.#looks.delete(sessionId);
      void process.send("Target.detachFromTarget", { sessionId }).catch(() => {});
    });
    this.#looks.set(sessionId, film);
    await tab.film?.end();
    tab.film = film;
    try {
      await film.begin(url);
    } catch (error) {
      await film.end();
      throw error;
    }
    return film;
  }

  /** Makes a video file of what was filmed. `who`: whose hand is in it. */
  async develop(tabId: string, filmed: Filmed, who: FilmMaker): Promise<Uint8Array> {
    const headers = { "Content-Type": "text/html; charset=utf-8" };
    // Only a page from an address has what makes videos, and Veynode's own browser opens no file.
    const server = Bun.serve({
      ...{ hostname: "127.0.0.1", port: 0 },
      fetch: () => new Response(`<!doctype html>\n<script>(${String(filmPage)})()</script>\n`, { headers }),
    });
    try {
      return await this.lookApart(tabId, server.url.href, USUAL, (look) => develop(look, filmed, who));
    } finally {
      await server.stop(true);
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
    const tab: Tab = { isApart: true };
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
      throw new Error(`${error.message}. It cannot be loaded anew either: close_tab and open_page bring another one`);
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

  #drop(tabId: string, stays = false): void {
    const tab = this.#tabs.get(tabId);
    if (!tab) return;
    clearTimeout(tab.rest);
    tab.viewer = undefined;
    this.agentBrowser?.leave(tabId);
    this.#tabs.delete(tabId);
    this.#endPage(tab, stays);
  }

  /** Whether the window with the web app is open. */
  get hasWindow(): boolean {
    return this.#hasWindow;
  }

  /** The process it is of. */
  get windowPid(): number | undefined {
    return this.#hasWindow ? this.#ownPid : undefined;
  }

  /** Opens the window with the web app, or brings it to the front. `notice`: the notification whose chat it is to show. */
  async openWindow(notice?: Notice): Promise<void> {
    if (!hasDesktop())
      throw new Error("Veynode was started without a desktop. In a terminal on the desktop, run: vn restart");
    await this.install();
    const { process } = await this.#browser(OWN_ENGINE);
    this.#setWindow(true);
    this.#keep(OWN_ENGINE);
    await process.send("Veynode.openWindow", { url: this.#options.page, notice });
  }

  /** Tells the web app in the window, if there is one. With `front` the window comes to the front first. */
  async tellWindow(said: WindowSaid, front: boolean): Promise<void> {
    if (this.#hasWindow) await (await this.#browsers.get(OWN_ENGINE))?.process.send("Veynode.say", { said, front });
  }

  /**
   * Shows a notification where the system needs no program of its own for that (server/system-notices.ts), also while the
   * window is closed. Not where its browser is not installed: nothing is got for this.
   */
  async notify(notice: Notice): Promise<void> {
    if (!hasDesktop() || !this.#own.told.isInstalled) return;
    const { process } = await this.#browser(OWN_ENGINE);
    this.#notifiedAt = Date.now();
    this.#rest(OWN_ENGINE);
    await process.send("Veynode.notify", { notice });
  }

  #setWindow(isOpen: boolean): void {
    if (this.#hasWindow === isOpen) return;
    this.#hasWindow = isOpen;
    this.onWindow?.();
  }

  /** Puts Veynode with the person's other apps, or takes it away there. */
  async place(on: boolean): Promise<void> {
    if (on) {
      await this.install();
      return await this.#own.place(this.#options.command);
    }
    // Elsewhere that is only an entry in the menu. Here the browser runs from it.
    if (process.platform !== "darwin") return await this.#own.takeAway();
    if (this.#hasWindow) throw new Error("Close Veynode's window first: it is that app");
    await this.#endBrowser(OWN_ENGINE, () => this.#own.takeAway());
  }

  async stop(): Promise<void> {
    this.agentBrowser?.stop();
    for (const { rest } of this.#tabs.values()) clearTimeout(rest);
    await Promise.all([...this.#browsers.keys()].map((id) => this.#endBrowser(id)));
  }

  #engine(): string {
    const engine = engineOf(this.engines, this.#config());
    if (engine === undefined) throw new Error("There is no browser on this computer yet");
    return engine;
  }

  #nameOf(engine: string): string {
    const id = isYours(engine) ? engine.slice(YOURS_ENGINE.length) : engine;
    return id === OWN_ENGINE ? "Veynode" : (this.#found().find((one) => one.id === id)?.name ?? id);
  }

  #shownIn(engine: string): Opened {
    return { engine: this.#nameOf(engine), isYours: isYours(engine) };
  }

  /** The page of a tab for who watches it now: the one there is, or a new one. */
  async #show(tab: Tab): Promise<Opened> {
    const engine = this.#engine();
    const there = await tab.page?.catch(() => undefined);
    if (there && there.browser.id !== engine) this.#endPage(tab);
    else if (there && tab.page) {
      if (await this.#attachAnew(tab, there)) return this.#shownIn(engine);
      this.#endPage(tab);
    }
    // What has opened it would not know another one.
    if (tab.popup) throw new Error("This window has closed");
    await this.#begin(engine, tab);
    return this.#shownIn(engine);
  }

  /** `size`: it is only for a look, apart from the tab. */
  #begin(engine: string, tab: Tab, size?: PageSize): Promise<Page> {
    const page = this.#start(engine, tab, size);
    tab.page = page;
    tab.engine = engine;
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
    page.form = undefined;
    // What was stopped for the session before does not wait any more.
    if (page.stoppedRequest !== undefined) page.login = page.stoppedRequest = undefined;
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
    // It has lost these with the session before. Nobody waits for them here: a page that hangs does not take them.
    sizeAgain(page);
    // Else a phone that comes back to its page would take it for one that a computer had.
    if (page.agent) nameIt(browser, page.sessionId, page.agent).catch(() => {});
    return true;
  }

  async #start(engine: string, tab: Tab, size?: PageSize): Promise<Page> {
    const browser = await this.#browser(engine);
    this.#keep(engine);
    const [targetId, sessionId] = await this.#place(browser, tab, size !== undefined);
    const page: Page = { browser, targetId, sessionId, size: {}, unheard: 0, turn: Promise.resolve() };
    this.#pages.set(sessionId, { tab, page });
    // In the person's own browser it is as large as their window, until somebody watches it from elsewhere.
    if (isYours(engine) && !size) await browser.process.send("Page.enable", {}, sessionId);
    else page.size = await shape(browser, sessionId, size ?? USUAL);
    return page;
  }

  /** A page there for a tab, with a session of it. */
  async #place(browser: Running, tab: Tab, isApart: boolean): Promise<[targetId: string, sessionId: string]> {
    const { left } = tab;
    tab.left = undefined;
    if (left !== undefined && isYours(browser.id)) {
      // Unless the person has closed it.
      const again = await attach(browser, left).catch(() => undefined);
      if (again) {
        // What they have opened from it meanwhile is theirs.
        const { targetInfos } = await browser.process.send("Target.getTargets", { filter: [{ type: "page" }] });
        for (const { targetId, openerId } of targetInfos as Target[])
          if (openerId === left) browser.known.add(targetId);
        return [left, again];
      }
    }
    // In a window of its own: one that shares it with another page gets the size of that window now and then. In the
    // person's own browser it is one more tab, which does not come to the front.
    const how = isYours(browser.id) ? (isApart ? { hidden: true } : { background: true }) : { newWindow: true };
    const targetId = await openIn(browser, { url: "about:blank", ...how });
    return [targetId, await attach(browser, targetId)];
  }

  /** What who watches a page asks of it. */
  async #command(tab: Tab, method: string, params: Fields): Promise<Fields> {
    const page = await tab.page;
    if (!page) throw new Error("This page is not open any more");
    // These are for all of the browser, and not for one page.
    if (
      /^(Browser|Extensions|Target)\.|^Veynode\.(?!(drawn|show|hide|listen|heard|login|file|choose|part|drop|print)$)/.test(
        method,
      )
    )
      throw new Error("A page has no such command");
    if (isYours(page.browser.id)) {
      if (NOT_OF_YOURS.test(method)) throw new Error("This is not for the person's own browser");
      // One that is all at once on a phone may lose its sign-in, or have the person confirm it.
      if (method === "Emulation.setUserAgentOverride") return {};
    }
    if (method === "Emulation.setUserAgentOverride") {
      page.agent = params;
      return await nameIt(page.browser, page.sessionId, params);
    }
    if (method === "Emulation.setDeviceMetricsOverride") page.size = params;
    // Who only moves over it does nothing there.
    if (method.startsWith("Input.") && !(params.type === "mouseMoved" && !params.buttons)) tab.usedAt = Date.now();
    if (method === "Veynode.login") return await answerLogin(page, params as WebLoginAnswer);
    if (method === "Veynode.file") await this.#files.take(tab, params as { id: string; name: string; data: string });
    else if (method === "Veynode.choose") {
      const files = this.#files.given(tab, params.ids as string[]);
      const to = { files, backendNodeId: params.node };
      await page.browser.process.send("DOM.setFileInputFiles", to, page.sessionId);
    } else if (method === "Veynode.part") return await this.#files.part(tab, String(params.id), Number(params.from));
    else if (method === "Veynode.print") {
      const { data } = await page.browser.process.send("Page.printToPDF", { printBackground: true }, page.sessionId);
      const file = Buffer.from(data as string, "base64");
      await this.#files.keep(tab, String(params.name), file, (told) => tellOf(tab, "Veynode.download", told));
    } else if (method === "Veynode.drop") this.#files.drop(tab, String(params.id));
    else if (method === "Veynode.drawn") page.cast?.drawn(params.number as number);
    else if (method === "Veynode.listen") {
      page.form = (params as WebListen).form;
      page.cast?.listen(page.form);
    } else if (method === "Veynode.heard") page.unheard = Math.max(0, page.unheard - Number(params.count));
    else if (method === "Veynode.show") await this.#picture(tab, page, params as WebShow);
    else if (method === "Veynode.hide") {
      await this.#picture(tab, page, undefined);
      await this.#drawn(tab);
    } else {
      const done = await page.browser.process.send(method, params, page.sessionId);
      if (method === "Page.navigate" && done.errorText === NO_LOGIN && isEmpty(page.browser.id))
        return await navigateAsked(page, params, done);
      if (method === "Input.dispatchKeyEvent" && !params.text) pressed(page);
      return done;
    }
    return {};
  }

  /** Has the page send its picture like this, or not at all. One after another: who is overtaken would never have one. */
  #picture(tab: Tab, page: Page, show: WebShow | undefined): Promise<void> {
    const { viewer } = tab;
    const now = async () => {
      page.showAgain = now;
      await page.cast?.end();
      // Somebody else may have it by now, who asks for another one.
      page.cast = show && tab.viewer === viewer ? this.#cast(tab, page, show) : undefined;
      if (page.cast) await this.#drawNow(tab, page);
      page.cast?.listen(page.form);
      await page.cast?.begin();
    };
    const turn = page.turn.then(now);
    page.turn = turn.catch(() => {});
    return turn;
  }

  #cast(tab: Tab, page: Page, show: WebShow): Cast {
    const { browser, sessionId, targetId } = page;
    const { process } = browser;
    const { viewer } = tab;
    page.unheard = 0;
    const send: SendPicture = (kind, payload) => {
      if (tab.viewer !== viewer) return;
      // A line that is too slow for it would fall behind with all that comes after it, the chats too.
      if (kind === WEB.sound && ++page.unheard > MOST_UNHEARD) return void page.unheard--;
      viewer?.send(kind, payload);
    };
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
    if (browser.names?.hear(event)) return;
    if (sessionId !== undefined) this.#looks.get(sessionId)?.hear(event);
    for (const { page } of this.#pages.values()) if (page.browser === browser && page.cast?.hear(event)) return;
    if (sessionId === undefined) {
      if (method === "Veynode.windowClosed") {
        this.#setWindow(false);
        this.#rest(browser.id);
      } else if (method === "Veynode.windowWanted") void this.openWindow().catch(console.error);
      else if (method === "Veynode.popup") void this.#popup(browser, params as Popup);
      else if (method === "Veynode.login") this.#login(browser, params as WebLogin & { targetId: string });
      else if (method === "Veynode.download") {
        const { targetId, name } = params as { targetId: string; name: string };
        this.#download(browser, this.#pageOf(browser, targetId)?.tab, String(params.id), name);
      } else if (method === "Veynode.downloaded" || method === "Browser.downloadProgress")
        this.#downloaded(browser, params as unknown as Progress);
      else if (method === "Target.targetCreated") this.#sendAway(browser, params.targetInfo as Target);
      else if (method === "Target.targetDestroyed")
        this.#ended(browser, params.targetId as string, "The page has ended");
      else if (method === "Target.targetCrashed") this.#ended(browser, params.targetId as string, CRASHED);
      else if (method === "Target.detachedFromTarget" && isYours(browser.id)) {
        const { page, isOver } = this.#pages.get(params.sessionId as string) ?? {};
        if (page && !isOver) this.#ended(browser, page.targetId, GONE);
      }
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
    if (isYours(browser.id)) {
      // With the cookies in them, which nobody here asks for.
      if (method.endsWith("ExtraInfo")) return;
      if (method === "Inspector.targetCrashed") return this.#ended(browser, page.targetId, CRASHED);
      const isWindow = method === "Page.windowOpen";
      if (isWindow || (method === "Page.frameRequestedNavigation" && params.disposition === "newTab")) {
        const isOurs = tab.hands || (tab.viewer && Date.now() - (tab.usedAt ?? 0) < PRESSED_MS);
        void this.#opened(
          browser,
          tab,
          page,
          isOurs ? ((params.windowFeatures as string[]) ?? ["toolbar"]) : undefined,
        );
        if (!isOurs) return;
      }
    }
    if (method === "Page.downloadWillBegin" && isEmpty(browser.id))
      return this.#download(browser, isOver ? undefined : tab, String(params.guid), String(params.suggestedFilename));
    // Another page has come, and nobody waits for the answer to that one's question any more.
    if (page.login && method === "Page.frameNavigated" && !(params.frame as { parentId?: string }).parentId) {
      void answerLogin(page, { id: page.login.id }).catch(() => {});
    }
    if (method === "Fetch.requestPaused")
      return void process.send("Fetch.continueRequest", { requestId: params.requestId }, sessionId).catch(() => {});
    if (method === "Fetch.authRequired") {
      const { requestId, authChallenge } = params as { requestId: string; authChallenge: { origin: string } };
      page.stoppedRequest = requestId;
      const site = new URL(authChallenge.origin).host;
      return this.#login(browser, { targetId: page.targetId, id: ++this.#logins, site });
    }
    const answer = (accept: boolean) =>
      void process.send("Page.handleJavaScriptDialog", { accept }, sessionId).catch(() => {});
    if (isOver) return void (method === "Page.javascriptDialogOpening" && answer(false));
    if (method === "Page.windowOpen" && isEmpty(browser.id))
      void this.#opened(browser, tab, page, params.windowFeatures as string[]);
    /** Before it goes to another page, one that nobody watches is not asked, also when an agent leads it there. */
    const isAsked = tab.viewer !== undefined || (!!tab.hands && params.type !== "beforeunload");
    /** In their own browser the person sees it, and answers it there. */
    const isTheirs = isYours(browser.id) && !tab.viewer && !tab.hands && !tab.isApart;
    if (isAsked || isTheirs || page.dialog) ask(page, event);
    if (method === "Security.certificateError") {
      const { eventId, requestURL } = params as { eventId: number; requestURL: string };
      // As a dev server has it that made its own.
      const action = isLocalAddress(requestURL) ? "continue" : "cancel";
      void process.send("Security.handleCertificateError", { eventId, action }, sessionId).catch(() => {});
    } else if (tab.viewer) {
      if (isRead(method)) tab.viewer.send(WEB.text, encoder.encode(JSON.stringify({ method, params })));
    }
    // The page would wait for ever. When it goes, what was written there goes too, as in Veynode's own browser.
    else if (method === "Page.javascriptDialogOpening" && !isAsked && !isTheirs) answer(params.type === "beforeunload");
  }

  /** Nobody would get what a page that nobody watches has them keep. */
  #download(browser: Running, tab: Tab | undefined, id: string, name: string): void {
    if (!tab?.viewer) return cancelDownload(browser, id);
    this.#files.begin(tab, id, name, (told) => tellOf(tab, "Veynode.download", told));
  }

  #downloaded(browser: Running, { guid, receivedBytes, totalBytes, state }: Progress): void {
    const now = { inProgress: "coming", completed: "here", canceled: "failed" } as const;
    const goesOn = this.#files.went(guid, {
      received: receivedBytes,
      ...(totalBytes > 0 && { bytes: totalBytes }),
      state: now[state],
    });
    if (!goesOn && state === "inProgress") cancelDownload(browser, guid);
  }

  /** A page has opened a small window, for who watches that. */
  async #popup(browser: Running, { targetId, opener, width, height }: Popup): Promise<void> {
    const of = this.#pageOf(browser, opener)?.tab;
    const [tabId] = [...this.#tabs].find(([, tab]) => tab === of) ?? [];
    if (!of?.viewer || tabId === undefined)
      return void browser.process.send("Target.closeTarget", { targetId }).catch(() => {});
    const told = { id: `${tabOf(tabId)}/${targetId}`, width, height };
    const tab: Tab = { popup: { of, told }, engine: browser.id };
    this.#tabs.set(told.id, tab);
    const size = { width, height, deviceScaleFactor: 0, mobile: false };
    tab.page = attach(browser, targetId).then((sessionId) => {
      const page: Page = { browser, targetId, sessionId, size, unheard: 0, turn: Promise.resolve() };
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

  /**
   * A page in an installed browser has opened another one there. A small window is shown over it, and any other is closed,
   * as who watches opens a tab for it. All others in the person's own browser are theirs: nothing happens to them, nor to
   * one without `features`, which the person has opened by a press in that browser itself.
   */
  async #opened(browser: Running, tab: Tab, page: Page, features: string[] | undefined): Promise<void> {
    const { process, known } = browser;
    try {
      for (let tries = 0; tries < OPENED.tries; tries++) {
        await Bun.sleep(OPENED.ms);
        const { targetInfos } = await process.send("Target.getTargets", { filter: [{ type: "page" }] });
        const isIt = ({ targetId, openerId }: Target) => openerId === page.targetId && !known.has(targetId);
        const targetId = (targetInfos as Target[]).find(isIt)?.targetId;
        if (targetId === undefined) continue;
        known.add(targetId);
        if (!features) return;
        const popups = [...this.#tabs.values()].filter(({ popup }) => popup?.of === tab).length;
        if (!isSmallWindow(features) || popups >= MOST_POPUPS)
          return void (await process.send("Target.closeTarget", { targetId }));
        const px = (name: string, usual: number) =>
          Number(features.find((one) => one.startsWith(`${name}=`))?.slice(name.length + 1)) || usual;
        const size = { width: px("width", 520), height: px("height", 640) };
        return await this.#popup(browser, { targetId, opener: page.targetId, ...size });
      }
    } catch {
      // It has ended meanwhile, or the browser has.
    }
  }

  #pageOf(browser: Running, targetId: string): { tab: Tab; page: Page } | undefined {
    return [...this.#pages.values()].find(({ page }) => page.browser === browser && page.targetId === targetId);
  }

  #login(browser: Running, { targetId, id, site }: WebLogin & { targetId: string }): void {
    const { tab, page } = this.#pageOf(browser, targetId) ?? {};
    if (!page || !tab) return void browser.process.send("Veynode.login", { id }).catch(() => {});
    page.login = { id, site };
    if (tab.viewer) tellOf(tab, "Veynode.login", page.login);
    else void answerLogin(page, { id }).catch(() => {});
  }

  /** Who watches hears of a window that a page wants (`Page.windowOpen`), and opens a tab for it if it is no small one. */
  #sendAway(browser: Running, target: Target): void {
    const { targetId, type, openerId } = target;
    if (type !== "page" || browser.known.has(targetId)) return;
    if (browser.opening > 0) return void setTimeout(() => this.#sendAway(browser, target), 50);
    // `#opened` sees to it. Should that miss it, nobody else would know of it.
    if (openerId !== undefined && this.#pageOf(browser, openerId)?.tab.viewer)
      return void setTimeout(() => this.#sendAway(browser, { targetId, type }), 2 * OPENED.tries * OPENED.ms);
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

  /** `stays`: it goes on in the person's own browser, and only Veynode has nothing to do with it any more. */
  #endPage(tab: Tab, stays = false): void {
    const { page } = tab;
    tab.page = undefined;
    this.#files.gone(tab);
    for (const [id, { popup, viewer }] of this.#tabs) {
      if (popup?.of !== tab) continue;
      viewer?.closed(false, GONE);
      this.#drop(id, stays);
    }
    page
      ?.then(async (page) => {
        const { browser, targetId, sessionId, cast } = page;
        page.stopped ??= GONE;
        this.#pages.delete(sessionId);
        this.#rest(browser.id);
        void cast?.end();
        if (stays) tab.left = targetId;
        await browser.process.send(...(stays ? leaving(sessionId) : closing(targetId)));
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
    // It would ask the person again the next time, who may be elsewhere then.
    if (isYours(id)) return;
    const isBusy = [...this.#pages.values()].some(({ page }) => page.browser.id === id);
    if (isBusy || (id === OWN_ENGINE && this.#hasWindow)) return;
    const pressable = id === OWN_ENGINE ? this.#notifiedAt + NOTICE_MS - Date.now() : 0;
    this.#idle.set(
      id,
      setTimeout(() => void this.#endBrowser(id), Math.max(IDLE_MS, pressable)),
    );
  }

  /** `after`: what is to be done before it can start again. */
  #endBrowser(id: string, after: () => void | Promise<void> = () => {}): Promise<void> {
    this.#keep(id);
    if (isYours(id)) this.#linking?.abort();
    const running = this.#browsers.get(id);
    this.#browsers.delete(id);
    const end = async (browser: Running) => {
      if (isYours(id)) await this.#leaveAll(browser);
      await browser.process.end();
    };
    const ended = Promise.all([running?.then(end).catch(() => {}), this.#ending.get(id)]);
    const through = ended.then(after);
    this.#ending.set(
      id,
      through.catch(() => {}),
    );
    return through;
  }

  /** The pages of the person's own browser stay there, and those that are watched would wait for who does. */
  async #leaveAll({ id, process }: Running): Promise<void> {
    const watched = [...this.#pages.values()].filter(({ tab, page }) => page.browser.id === id && tab.viewer);
    const told = watched.map(({ page }) =>
      process.send("Page.addScriptToEvaluateOnNewDocument", LEAVES, page.sessionId).catch(() => {}),
    );
    if (told.length > 0) await Promise.race([Promise.all(told), Bun.sleep(LEAVE_MS)]);
  }

  /** The browser with this id, started if it does not run. */
  #browser(id: string): Promise<Running> {
    const there = this.#browsers.get(id);
    if (there) return there;
    const onEnd = () => {
      // Another one may run by now.
      if (this.#browsers.get(id) === starting) this.#browsers.delete(id);
    };
    const starting = Promise.resolve(this.#ending.get(id)).then(() =>
      isYours(id) ? this.#linkBrowser(id, onEnd) : this.#startBrowser(id, onEnd),
    );
    this.#browsers.set(id, starting);
    starting.catch(() => void (this.#browsers.get(id) === starting && this.#browsers.delete(id)));
    return starting;
  }

  /** The person's own, which runs already. */
  async #linkBrowser(id: string, onEnd: () => void): Promise<Running> {
    const found = this.#found().find((one) => YOURS_ENGINE + one.id === id);
    if (!found) throw new Error("This browser is not installed any more");
    const { signal } = (this.#linking = new AbortController());
    this.#linkedTo = id;
    let running: Running | undefined;
    const on = {
      asks: () => this.#tellLink("asks"),
      event: (event: BrowserEvent) => running && this.#hear(running, event),
      end: () => {
        onEnd();
        if (running) this.#over(running, `Veynode is not connected to ${found.name} any more`);
        this.#tellLink(undefined);
      },
    };
    try {
      const process = await YourBrowser.link(found, on, signal);
      running = { id, process, known: new Set(), opening: 0, films: false };
      this.#tellLink("on");
      return running;
    } catch (error) {
      this.#tellLink(error instanceof NotLinked && !signal.aborted ? error.link : undefined);
      throw error;
    }
  }

  /** It has ended, and all of its pages with it. */
  #over(browser: Running, why: string): void {
    for (const [sessionId, { tab, page }] of this.#pages) {
      if (page.browser !== browser) continue;
      this.#pages.delete(sessionId);
      page.stopped = why;
      tab.page = undefined;
      this.#files.gone(tab);
      // It goes on there, and is the tab's again with the next connection.
      if (isYours(browser.id)) tab.left = page.targetId;
      tab.viewer?.closed(false, why);
      tab.viewer = undefined;
      if (tab.popup) this.#tabs.delete(tab.popup.told.id);
    }
  }

  async #startBrowser(id: string, onEnd: () => void): Promise<Running> {
    const profile = this.#profile(id);
    mkdirSync(profile, { recursive: true, mode: 0o700 });
    const isOwn = id === OWN_ENGINE;
    // It would open the pages again that were open when it ended, and nobody would know of them.
    if (!isOwn) await removeFolder(join(profile, "Default", "Sessions"));
    const { program, command: opens, alone = [] } = this.#options;
    const found = this.#found().find((one) => one.id === id);
    const records = this.#noRecorder.has(id) ? undefined : program;
    if (isOwn) await this.#own.placeAnew(opens);
    const command = isOwn ? this.#own.command(opens) : found && headless(found.program, records);
    if (!command) throw new Error("This browser is not installed any more");
    let isGivenUp = false;
    const process = new BrowserProcess(
      [...(isOwn ? alone : []), ...command, `--user-data-dir=${profile}`],
      (event) => this.#hear(running, event),
      () => {
        if (isGivenUp) return;
        onEnd();
        if (isOwn) this.#setWindow(false);
        this.#over(running, "The browser has ended");
      },
    );
    const running: Running = { id, process, known: new Set(), opening: 0, films: records !== undefined };
    if (isOwn) this.#ownPid = process.pid;
    if (!isOwn) await process.start();
    else {
      await process.start().catch((error: unknown) => {
        this.#tellBlocked(error instanceof NotAllowed);
        if (!(error instanceof NotAllowed)) throw error;
        // The tab has a button for it. An agent and `vn desktop` have only this.
        throw new Error(`${error.message}. Allow it there once: ${this.allowing}`, { cause: error });
      });
      this.#tellBlocked(false);
      await process.send("Veynode.downloads", { folder: this.#files.downloads });
      return running;
    }
    try {
      if (records !== undefined) await loadRecorder(process, records);
    } catch (error) {
      if (process.isOver) throw error;
      // What records its pages keeps them silent there too. Without that it is told to play nothing as it starts.
      isGivenUp = true;
      this.#noRecorder.add(id);
      await process.end();
      return await this.#startBrowser(id, onEnd);
    }
    // Before it tells of new pages, and before those wait for their names: this takes one for a moment.
    const agent = await agentOf(process, id).catch(() => undefined);
    await process.send("Target.setDiscoverTargets", { discover: true });
    await process.send("Browser.setDownloadBehavior", {
      ...{ behavior: "allowAndName", downloadPath: this.#files.downloads, eventsEnabled: true },
    });
    if (agent) await (running.names = new Names(process, agent)).begin();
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

async function attach({ id, process, names }: Running, targetId: string): Promise<string> {
  const first = names?.take(targetId);
  const { sessionId } = (
    first === undefined
      ? await process.send("Target.attachToTarget", { targetId, flatten: true })
      : { sessionId: first }
  ) as { sessionId: string };
  // In the background it draws nothing else, as nobody would see it there.
  if (isYours(id)) await process.send("Emulation.setFocusEmulationEnabled", { enabled: true }, sessionId);
  // Veynode's own does this by itself.
  else if (id !== OWN_ENGINE) {
    await process.send("Security.enable", {}, sessionId);
    await process.send("Security.setOverrideCertificateErrors", { override: true }, sessionId);
    // Nobody waits for it here: a page that hangs does not take it.
    if (first === undefined) names?.give(sessionId).catch(() => {});
  }
  return sessionId;
}

const nameIt = ({ names, process }: Running, sessionId: string, name: Fields): Promise<Fields> =>
  names?.give(sessionId, name) ?? process.send("Emulation.setUserAgentOverride", name, sessionId);

/**
 * Gives a new page the form that the app has for a phone, or for a window: without one it is tiny in a browser without
 * windows. The size it has then.
 */
async function shape(
  browser: Running,
  sessionId: string,
  { width, height, mobile, isDark }: PageSize,
): Promise<Fields> {
  const { process } = browser;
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
  await nameIt(browser, sessionId, { ...phoneAgent(version, width) });
  return size;
}

/**
 * Has a page draw nothing, or go on with it. All else in it goes on: its timers, and what it hears from its server.
 * Veynode's own browser has no word for that. But once it was asked for a picture of a part of a page, it draws that page
 * only once a second until somebody records it. So it is with Electron 45, and is to be looked at again with the next one:
 * where it is over, a page draws on for nobody. In a session of its own: when that of who watches ends before the page has
 * answered, it could never be put to rest again.
 */
async function drawing(page: Page, draws: boolean): Promise<void> {
  const { browser, targetId } = page;
  const { id, process } = browser;
  const px = { format: "jpeg", quality: 1 };
  if (id !== OWN_ENGINE) {
    const { windowId } = await process.send("Browser.getWindowForTarget", { targetId });
    const bounds = { windowState: draws ? "normal" : "minimized" };
    await process.send("Browser.setWindowBounds", { windowId, bounds });
    // It draws the page as large as its window then, and only now and then.
    if (draws) sizeAgain(page);
    return;
  }
  const sessionId = await attach(browser, targetId);
  try {
    if (draws) {
      await process.send("Page.startScreencast", { ...px, maxWidth: 1, maxHeight: 1 }, sessionId);
      await process.send("Page.stopScreencast", {}, sessionId);
    } else {
      const clip = { x: 0, y: 0, width: 1, height: 1, scale: 1 };
      await process.send("Page.captureScreenshot", { ...px, clip }, sessionId);
    }
  } finally {
    void process.send(...leaving(sessionId)).catch(() => {});
  }
}

/** One that hangs has nothing left to lose. */
async function hasWork(tab: Tab): Promise<boolean> {
  const page = await tab.page?.catch(() => undefined);
  if (!page) return false;
  const { process } = page.browser;
  const said = process.send("Runtime.evaluate", { expression: HAS_WORK }, page.sessionId).catch(() => ({}) as Fields);
  const { result } = (await Promise.race([said, Bun.sleep(LEAVE_MS)])) ?? {};
  return (result as { value?: unknown } | undefined)?.value === true;
}

const cancelDownload = ({ process }: Running, guid: string): void =>
  void process.send("Browser.cancelDownload", { guid }).catch(() => {});

const closing = (targetId: string): [string, Fields] => ["Target.closeTarget", { targetId }];
const leaving = (sessionId: string): [string, Fields] => ["Target.detachFromTarget", { sessionId }];

const sizeAgain = ({ browser, sessionId, size }: Page): void =>
  void (
    size.width !== undefined &&
    browser.process.send("Emulation.setDeviceMetricsOverride", size, sessionId).catch(() => {})
  );

/**
 * After some keys, such as Escape, an installed browser draws a page as large as its window, and the page itself hears
 * nothing of it. That is a moment after its answer, so it is told the size once more a little later.
 */
const pressed = (page: Page): void => void setTimeout(() => sizeAgain(page), RESIZED_MS);

/** The rest of what is asked of a page has a limit of its own. `why`: it took too long. */
async function inTime<T>(place: Promise<T>, why: () => string): Promise<T> {
  const late = Promise.withResolvers<never>();
  const timer = setTimeout(() => late.reject(new Error(why())), PLACE_MS);
  return await Promise.race([place, late.promise]).finally(() => clearTimeout(timer));
}

/**
 * Goes there once more, and has the browser ask us for the name and the password that it could ask nobody for. `failed`:
 * how that went. Only then: every page that this is on for waits for us.
 */
async function navigateAsked({ browser, sessionId }: Page, params: Fields, failed: Fields): Promise<Fields> {
  const send = (method: string, params?: Fields) => browser.process.send(method, params, sessionId);
  // First comes the page that says how it failed, and who watches would take that for the end of the question.
  for (let tries = 0; ; tries++) {
    const { frameTree } = (await send("Page.getFrameTree")) as { frameTree: { frame: { loaderId: string } } };
    if (frameTree.frame.loaderId === failed.loaderId) break;
    if (tries === OPENED.tries) return failed;
    await Bun.sleep(OPENED.ms);
  }
  await send("Fetch.enable", LOGINS);
  try {
    return await send("Page.navigate", params);
  } finally {
    // The browser knows them now.
    void send("Fetch.disable").catch(() => {});
  }
}

/** Gives a site the name and the password it waits for, or none. */
function answerLogin(page: Page, answer: WebLoginAnswer): Promise<Fields> {
  const { browser, sessionId, stoppedRequest: requestId } = page;
  page.login = page.stoppedRequest = undefined;
  if (requestId === undefined) return browser.process.send("Veynode.login", answer, sessionId);
  const { name: username, password = "" } = answer;
  const authChallengeResponse =
    username === undefined ? { response: "CancelAuth" } : { response: "ProvideCredentials", username, password };
  return browser.process.send("Fetch.continueWithAuth", { requestId, authChallengeResponse }, sessionId);
}

/** What the page asks the person with `alert` and the like, until they have answered. */
function ask(state: State, { method, params }: BrowserEvent): void {
  if (method === "Page.javascriptDialogOpening") {
    const { type, message, url } = params as { type: string; message: string; url: string };
    const words = plainText(beginning(message.replace(/\s+/g, " "), 200));
    // Nobody has asked the person yet whether an agent may see what is on another site.
    const what = isLocalAddress(url) && words ? `${type}: ${words}` : type;
    state.stopped = `The page asks the person something (${what}), and waits for that`;
    state.dialog = { type, message: words, url };
  } else if (method === "Page.javascriptDialogClosed") state.stopped = state.dialog = undefined;
}

const tellOf = ({ viewer }: Tab, method: string, params: object): void =>
  viewer?.send(WEB.text, encoder.encode(JSON.stringify({ method, params })));

/**
 * Starts a browser of the person's without a window, and with nothing of what they have in it. `records`: with what. None
 * is there for one that takes no extension.
 */
const headless = (browser: string, records: string | undefined): string[] => [
  ...[browser, "--headless=new", "--remote-debugging-pipe", "--no-startup-window"],
  ...["--no-first-run", "--no-default-browser-check", "--disable-default-apps"],
  // Two px of a picture for each of the page's: what one asks for later does not make the pictures any sharper.
  ...["--force-device-scale-factor=2", "--disable-sync"],
  ...(records === undefined ? ["--mute-audio"] : recorderSwitches(records)),
];
