import { withoutSecrets } from "@veynode/protocol";
import { type ConsoleLine, lineOf, type RemoteValue } from "@veynode/protocol/printed";

import type { BrowserEvent, BrowserLink, Fields } from "./cdp";
import { fieldsIn, type Framed, type Node, textOf } from "./page-text";

/** `mobile`: as on a phone, with fingers. `isDark`: the person has it dark, or light. */
export type PageSize = { width: number; height: number; mobile: boolean; isDark?: boolean };
/** `status`: what its server answered, or 0. */
type Shown = PageSize & {
  title: string;
  status: number;
  /** All that is on it, in its own px, and from where to where of that is seen now. */
  content: { width: number; height: number; top: number; bottom: number };
};
/** Another `document` is another page, or the same one after it was loaded anew. */
export type Where = { url: string; document: string };
type Frame = {
  id: string;
  parentId?: string;
  url: string;
  urlFragment?: string;
  loaderId: string;
  /** What is seen is the browser's own page, which says that this one could not be had. */
  unreachableUrl?: string;
};
type FrameTree = { frame: Frame; childFrames?: FrameTree[] };
type Target = { targetId: string; type: string; url: string; parentId?: string };
type Picture = { type: "image"; data: string; mimeType: string };
type Line = ConsoleLine & { times: number };
/** Where something in the console was said. */
type Context = { origin: string; frameId: string | undefined };

/** A page that has not answered by then does not. */
const ANSWER_MS = 8_000;
/** So long it may take until a page is there. */
const LOAD_MS = 15_000;
/** Once it is loaded it may ask for what it is to show, and some never stop asking. */
const REST_MS = 2_000;
/** One that is drawn has its picture long before this. */
const DRAW_MS = 1_500;
/** What a frame was before may be seen for a moment after it has become another page. */
const STILL_MS = 250;
const MOST_TRIES = 5;
const TRY_MS = 50;
const EMPTY = "about:blank";
export const CRASHED = "The page has crashed";
const SILENT = "The page does not answer. A script in it may run without an end";

/** The longer side of a picture, in px. */
const MOST_PIXELS = 1400;
const QUALITY = 75;
/** A long page is told in several pictures of this width, or nobody could read it. */
const PART_WIDTH = 1000;
const MOST_PARTS = 6;
/** So much of what was said a browser keeps. */
const KEPT = 1000;

/** What runs in the page for a look does so beside its own scripts, which could have it answer anything. */
const OWN_WORLD = "Veynode's look";
const SINCE_LOADED = `performance.now() - performance.getEntriesByType("navigation")[0]?.loadEventEnd`;
/** On a phone the window counts as wide as what is on the page, also where the screen is not. */
const SHOWN = `(() => {
  const { width, height, scale } = visualViewport;
  const top = Math.round(scrollY);
  const all = document.scrollingElement ?? document.documentElement;
  const isClipped = [document.documentElement, document.body].some(
    (one) => one && /hidden|clip/.test(getComputedStyle(one).overflowX),
  );
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    mobile: /Android/.test(navigator.userAgent),
    isDark: matchMedia("(prefers-color-scheme: dark)").matches,
    title: document.title,
    status: performance.getEntriesByType("navigation")[0]?.responseStatus ?? 0,
    content: { width: isClipped ? 0 : all.scrollWidth, height: all.scrollHeight, top, bottom: top + Math.round(height) },
  };
})()`;
/** Some of a page only comes when somebody gets there. */
const WALK = `(async () => {
  const to = (top) => scrollTo({ top, behavior: "instant" });
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  for (let top = 0, n = 0; top < document.documentElement.scrollHeight && n < 20; top += innerHeight, n++) {
    to(top);
    await wait(50);
  }
  to(0);
  const coming = [...document.images].filter((one) => !one.complete);
  await Promise.race([wait(3000), Promise.all(coming.map((one) => one.decode().catch(() => {})))]);
  await wait(300);
})()`;
const HAS_FIXED = `[...document.querySelectorAll("body *")].some((one) => getComputedStyle(one).position === "fixed")`;

/** A page that answers nothing, whatever it is asked. */
export class Hangs extends Error {}

const notThere = (url: string, why = "") => {
  const code = why.replace(/^net::/, "");
  return new Error(`There is no page at ${withoutSecrets(url)}${code && ` (${code})`}`);
};

/** What the tools of an agent need of it. */
export type PageLook = Pick<
  Look,
  | "console"
  | "errors"
  | "frames"
  | "isLoaded"
  | "picture"
  | "settled"
  | "shown"
  | "still"
  | "text"
  | "walk"
  | "where"
  | "whole"
>;

/**
 * An agent's look at a page, in a session of its own. Who watches the page is in another one, so what that has set and
 * what it hears stays as it is. The browser tells each new session what was said in the console since the page was
 * loaded, so nobody has to listen before somebody asks.
 */
export class Look {
  readonly #process: BrowserLink;
  readonly #sessionId: string;
  readonly #stopped: () => string | undefined;
  readonly #until = Date.now() + LOAD_MS;
  /** How far each document has come, as the browser calls it. */
  readonly #marks = new Map<string, Set<string>>();
  #document = "";
  /** The page itself, among its frames. */
  main = "";
  /** When a frame in it last became another page, or was about to. */
  #changedAt = Date.now();
  readonly #said: BrowserEvent[] = [];
  readonly #contexts = new Map<number, Context>();
  /** Who else listens: an agent's hand on it. */
  onEvent: ((event: BrowserEvent) => void) | undefined;
  /** It has just been led to its address. */
  #isNew = false;
  #hasCrashed = false;

  /** `stopped`: why the page answers nothing now, if somebody knows. */
  constructor(process: BrowserLink, sessionId: string, stopped: () => string | undefined) {
    this.#process = process;
    this.#sessionId = sessionId;
    this.#stopped = () => (this.#hasCrashed ? CRASHED : stopped());
  }

  hear(event: BrowserEvent): void {
    const { method, params } = event;
    this.onEvent?.(event);
    if (/^Page\.frame(RequestedNavigation|StartedNavigating|Navigated|Attached|Detached)$/.test(method))
      this.#changedAt = Date.now();
    if (method === "Page.lifecycleEvent") {
      const { loaderId, name } = params as { loaderId: string; name: string };
      this.#marks.set(loaderId, (this.#marks.get(loaderId) ?? new Set()).add(name));
    } else if (method === "Page.frameNavigated") {
      const { frame } = params as { frame: Frame };
      if (frame.parentId === undefined) [this.main, this.#document] = [frame.id, frame.loaderId];
    } else if (method === "Runtime.executionContextCreated") {
      const { id, origin, auxData } = params.context as { id: number; origin: string; auxData?: { frameId?: string } };
      this.#contexts.set(id, { origin, frameId: auxData?.frameId });
    } else if (method === "Inspector.targetCrashed") this.#hasCrashed = true;
    else if (/^(Runtime\.(consoleAPICalled|exceptionThrown)|Log\.entryAdded)$/.test(method)) this.#said.push(event);
  }

  /** The document there is now has come with all that it named. */
  get isLoaded(): boolean {
    return this.#marks.get(this.#document)?.has("load") === true;
  }

  /** Leads a page that is empty to its address. One that was not there is tried again: its server may run by now. */
  async begin(url: string): Promise<void> {
    await this.ask("Page.enable");
    await this.ask("Page.setLifecycleEventsEnabled", { enabled: true });
    const { frame } = await this.#frameTree();
    this.#document = frame.loaderId;
    this.main = frame.id;
    const to = frame.unreachableUrl ?? (frame.url === EMPTY ? url : undefined);
    if (to === undefined) return;
    if (to === "") throw new Error("There is no page in this tab yet");
    await this.#go(to);
    this.#isNew = true;
  }

  async #go(url: string): Promise<void> {
    const left = Math.max(this.#until - Date.now(), TRY_MS);
    const slow = new Error(
      `Nothing came from ${withoutSecrets(url)} yet. Its server may be slow the first time: try again`,
    );
    const went = await this.ask("Page.navigate", { url }, left, slow);
    const { errorText = "", loaderId } = went as { errorText?: string; loaderId?: string };
    // Who watches it may have led it somewhere meanwhile.
    if (errorText && errorText !== "net::ERR_ABORTED") throw notThere(url, errorText);
    if (loaderId !== undefined) this.#document = loaderId;
  }

  /** Waits until the page is loaded and at rest, but not for ever. Whether it is loaded then. */
  async settled(): Promise<boolean> {
    for (;;) {
      // Also so that one that hangs is known at once.
      const since = await this.value<number>(SINCE_LOADED).catch((error: unknown) => {
        // It is just becoming another one.
        if (error instanceof Hangs || this.#stopped()) throw error;
        return 0;
      });
      const marks = this.#marks.get(this.#document);
      if (marks?.has("load") && (marks.has("networkIdle") || since > REST_MS)) return true;
      if (Date.now() > this.#until) return marks?.has("load") === true;
      await Bun.sleep(TRY_MS);
    }
  }

  /**
   * Gets it anew, and waits for that. It is led to its own address, for a reload sends again what a form has sent, such
   * as an order. With a hash that would go nowhere, so only there it is a reload, unless it came from a form.
   */
  async reload(): Promise<void> {
    if (!this.#isNew) {
      const { url, document } = await this.where();
      const [address = ""] = url.split("#");
      await this.ask("Network.enable");
      await this.ask("Network.setCacheDisabled", { cacheDisabled: true });
      if (address === url || (await this.#isFromForm(address))) await this.#go(address);
      else {
        await this.ask("Page.reload", { ignoreCache: true });
        while (this.#document === document) {
          const why = this.#stopped();
          if (why !== undefined) throw new Error(why);
          if (Date.now() > this.#until) throw new Hangs(SILENT);
          await Bun.sleep(TRY_MS);
        }
      }
    }
    await this.settled();
    await this.where();
  }

  async #isFromForm(address: string): Promise<boolean> {
    const { currentIndex, entries } = (await this.ask("Page.getNavigationHistory")) as {
      currentIndex: number;
      entries: { url: string; transitionType: string }[];
    };
    // A step within the page has an entry of its own.
    const before = entries.slice(0, currentIndex + 1).toReversed();
    const other = before.findIndex(({ url }) => url.split("#")[0] !== address);
    return before.slice(0, other < 0 ? undefined : other).some((one) => one.transitionType === "form_submit");
  }

  async where(): Promise<Where> {
    const { frame } = await this.#frameTree();
    if (frame.unreachableUrl !== undefined) throw notThere(frame.unreachableUrl);
    if (frame.url === EMPTY) throw new Error("There is no page in this tab yet");
    return { url: `${frame.url}${frame.urlFragment ?? ""}`, document: frame.loaderId };
  }

  /** How it is shown now. */
  async shown(): Promise<Shown> {
    return await this.value(SHOWN);
  }

  /** The addresses of the frames that a picture of it has in it. */
  async frames(): Promise<string[]> {
    const isSeen = async ({ id }: { id: string }) => {
      try {
        const { backendNodeId } = await this.ask("DOM.getFrameOwner", { frameId: id });
        const box = await this.ask("DOM.getBoxModel", { backendNodeId }).catch(() => undefined);
        const { width = 0, height = 0 } = (box?.model ?? {}) as { width?: number; height?: number };
        return width > 1 && height > 1;
      } catch {
        // It is in a frame of another site, where nobody can ask for it here.
        return true;
      }
    };
    const frames = await this.inside();
    const seen = await Promise.all(frames.map(isSeen));
    return frames.filter((_, at) => seen[at]).map(({ url }) => url);
  }

  /** Does it while no frame in the page becomes another one: a picture would have in it what nobody was asked about. */
  async still<T>(does: () => Promise<T>): Promise<T> {
    const hasFrames = (await this.inside()).length > 0;
    for (let tries = 0; tries < MOST_TRIES; tries++) {
      if (hasFrames) await Bun.sleep(Math.max(this.#changedAt + STILL_MS - Date.now(), 0));
      const before = this.#changedAt;
      const done = await does();
      if (this.#changedAt === before) return done;
    }
    throw new Error("A frame in it becomes another page all the time, so there is no picture of it. Try read_page");
  }

  /** What is on it, as lines. `mayTell`: whether a frame from there belongs to it. */
  async text(mayTell: (url: string) => boolean): Promise<string[]> {
    const { url } = await this.where();
    const page = { url, nodes: await this.#nodesOf() };
    const frames = new Map<number, Framed>();
    for (const { id, url, isApart, document } of await this.inside()) {
      // One within a frame that runs by itself is in nothing that can be told here, and another is gone by now.
      const owner = await this.ask("DOM.getFrameOwner", { frameId: id }).catch(() => undefined);
      if (!owner) continue;
      const isTold = !isApart && mayTell(url);
      const nodes = isTold ? await this.#nodesIn(id, document) : undefined;
      if (nodes || !isTold) frames.set(owner.backendNodeId as number, { url, nodes });
    }
    const attributes = new Map<number, Record<string, string>>();
    const fields = [page, ...frames.values()].flatMap(({ nodes = [] }) => fieldsIn(nodes));
    const read = async (backendNodeId: number) => {
      const { node } = await this.ask("DOM.describeNode", { backendNodeId });
      const { attributes: said = [] } = node as { attributes?: string[] };
      const pairs = said.flatMap((name, at) => (at % 2 === 0 ? [[name, said[at + 1]!]] : []));
      attributes.set(backendNodeId, Object.fromEntries(pairs) as Record<string, string>);
    };
    // Without them the value is not told.
    await Promise.all(fields.map((id) => read(id).catch(() => {})));
    return textOf(page, frames, attributes);
  }

  async #nodesOf(frameId?: string): Promise<Node[]> {
    const tooLong = new Error("The page is too long to be read. screenshot_page shows how it looks");
    return (await this.ask("Accessibility.getFullAXTree", { frameId }, LOAD_MS, tooLong)).nodes as Node[];
  }

  /** Those of a frame, unless it is another page by the time they are here: that may be one from anywhere. */
  async #nodesIn(id: string, document: string | undefined): Promise<Node[] | undefined> {
    const nodes = await this.#nodesOf(id).catch((error: unknown) => {
      if (error instanceof Hangs) throw error;
      return undefined;
    });
    return (await this.inside()).some((one) => one.id === id && one.document === document) ? nodes : undefined;
  }

  /** What is seen of it now. Undefined: nothing, for in Veynode's window only the tab in front is drawn. */
  async picture(): Promise<(Picture & { height: number }) | undefined> {
    const notDrawn = new Error("The page is not drawn");
    const how = { format: "jpeg", quality: 90 };
    const drawn = await this.ask("Page.captureScreenshot", how, DRAW_MS, notDrawn).catch((error: unknown) => {
      if (error !== notDrawn) throw error;
    });
    if (!drawn) return undefined;
    const { data } = drawn;
    const small = await new Bun.Image(Buffer.from(data as string, "base64"))
      .resize(MOST_PIXELS, MOST_PIXELS, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: QUALITY })
      .toBuffer();
    const { height } = await new Bun.Image(small).metadata();
    return { ...pictureOf(small.toString("base64")), height };
  }

  /** Scrolls through it, so that all of it is there. Only for a page that nobody watches, as is `whole`. */
  async walk(): Promise<void> {
    await this.value(WALK);
  }

  /** All of it, in pictures from its top to its end. `told`: how much of its height that is. */
  async whole(): Promise<{ pictures: Picture[]; height: number; told: number; hasFixed: boolean }> {
    const { cssContentSize } = await this.ask("Page.getLayoutMetrics");
    const { width, height } = cssContentSize as { width: number; height: number };
    const scale = Math.min(1, PART_WIDTH / width);
    const most = MOST_PIXELS / scale;
    // One that is a little too long does not get another picture for its last lines.
    const parts = Math.max(1, Math.ceil(height / most - 0.1));
    const part = parts > MOST_PARTS ? Math.floor(most) : Math.ceil(height / parts);
    const told = Math.min(height, part * MOST_PARTS);
    const density = await this.value<number>("devicePixelRatio");
    const pictures: Picture[] = [];
    for (let y = 0; y < told; y += part) {
      const clip = { x: 0, y, width, height: Math.min(part, told - y), scale: scale / density };
      const how = { format: "jpeg", quality: QUALITY, captureBeyondViewport: true, clip };
      pictures.push(pictureOf((await this.ask("Page.captureScreenshot", how)).data as string));
    }
    return { pictures, height, told, hasFixed: await this.value(HAS_FIXED) };
  }

  /**
   * What was said in its console since it was loaded: the same only once, where it was said last. `mayTell`: whether a
   * frame from there belongs to it. `others`: how much those said that do not. `isCut`: something was said before that.
   */
  async console(mayTell: (url: string) => boolean): Promise<{ lines: Line[]; others: number; isCut: boolean }> {
    const { told, others } = await this.#printed(mayTell);
    await Promise.all(told.map((event) => this.#addPreviews(event)));
    const lines = new Map<string, Line>();
    for (const { method, params } of told) {
      const line = lineOf(method, params);
      if (!line) continue;
      const key = JSON.stringify(line);
      const { times } = lines.get(key) ?? { times: 0 };
      lines.delete(key);
      lines.set(key, { ...line, times: times + 1 });
    }
    const isCut = this.#said.filter(({ params }) => !params.entry).length >= KEPT;
    return { lines: [...lines.values()], others, isCut };
  }

  /** How much went wrong, as its console has it. */
  async errors(mayTell: (url: string) => boolean): Promise<number> {
    const { told } = await this.#printed(mayTell);
    return told.filter(({ method, params }) => lineOf(method, params)?.level === "error").length;
  }

  async #printed(mayTell: (url: string) => boolean): Promise<{ told: BrowserEvent[]; others: number }> {
    // The answers come after all that was said until now.
    await this.ask("Runtime.enable");
    await this.ask("Log.enable");
    const timeOf = ({ params }: BrowserEvent) => ((params.entry ?? params) as { timestamp?: number }).timestamp ?? 0;
    const said = this.#said.toSorted((a, b) => timeOf(a) - timeOf(b));
    const all = said.slice(said.findLastIndex(({ params }) => params.type === "clear") + 1);
    // Of a request that failed nobody says whose it was, only where it went.
    const others = new Set((await this.inside()).filter(({ url }) => !mayTell(url)).map(({ url }) => originOf(url)));
    const told = all.filter(({ params }) => {
      const { entry } = params as { entry?: { url?: string } };
      return entry ? !others.has(originOf(entry.url)) : this.#isTold(params, mayTell);
    });
    return { told, others: all.length - told.length };
  }

  /** Whether the page itself said it, or a frame that belongs to it. */
  #isTold(params: Fields, mayTell: (url: string) => boolean): boolean {
    const {
      exceptionDetails: thrown,
      executionContextId,
      stackTrace,
    } = params as {
      exceptionDetails?: { executionContextId?: number; url?: string };
      executionContextId?: number;
      stackTrace?: { callFrames: { url: string }[] };
    };
    const context = this.#contexts.get(thrown?.executionContextId ?? executionContextId ?? 0);
    if (context && context.frameId === this.main) return true;
    // A frame that is gone by now has none, and one that is kept apart says nothing of itself: then its script does.
    const script = thrown?.url ?? stackTrace?.callFrames[0]?.url;
    const from = context && URL.canParse(context.origin) ? context.origin : script;
    return from !== undefined && URL.canParse(from) && mayTell(from);
  }

  /** What is in an object is only told of one that is logged while somebody listens. */
  async #addPreviews({ params }: BrowserEvent): Promise<void> {
    const { args = [], exceptionDetails } = params as {
      args?: Remote[];
      exceptionDetails?: { exception?: Remote };
    };
    const values = [...args, ...(exceptionDetails?.exception ? [exceptionDetails.exception] : [])];
    const objects = values.filter(
      ({ type, subtype }) => type === "object" && !/^(error|null|node)$/.test(subtype ?? ""),
    );
    const how = { functionDeclaration: "function () { return this }", generatePreview: true };
    await Promise.all(
      objects.map(async (value) => {
        const got = await this.ask("Runtime.callFunctionOn", { objectId: value.objectId, ...how }).catch(
          () => undefined,
        );
        Object.assign(value, got && { preview: (got.result as Remote).preview });
      }),
    );
  }

  /** The frames in it. Another `document` is another page. Of those that run apart it is not known. */
  async inside(): Promise<{ id: string; url: string; isApart: boolean; document?: string }[]> {
    const inside = ({ childFrames = [] }: FrameTree): Frame[] =>
      childFrames.flatMap((one) => [one.frame, ...inside(one)]);
    const own = inside(await this.#frameTree());
    // Those of other sites are programs of their own, each a target within another.
    const { targetInfo } = (await this.ask("Target.getTargetInfo")) as { targetInfo: Target };
    const { targetInfos } = (await this.ask("Target.getTargets")) as { targetInfos: Target[] };
    const within = (parent: string): Target[] =>
      targetInfos
        .filter(({ type, parentId }) => type === "iframe" && parentId === parent)
        .flatMap((one) => [one, ...within(one.targetId)]);
    return [
      ...own.map(({ id, url, loaderId: document }) => ({ id, url, isApart: false, document })),
      ...within(targetInfo.targetId).map(({ targetId: id, url }) => ({ id, url, isApart: true })),
    ];
  }

  async #frameTree(): Promise<FrameTree> {
    return (await this.ask("Page.getFrameTree")).frameTree as FrameTree;
  }

  /** Where a look runs what it runs, in the page or in a frame of it. */
  async world(frameId = this.main): Promise<number> {
    return (await this.ask("Page.createIsolatedWorld", { frameId, worldName: OWN_WORLD })).executionContextId as number;
  }

  async value<T>(expression: string): Promise<T> {
    const contextId = await this.world();
    const how = { expression, contextId, returnByValue: true, awaitPromise: true };
    const { result, exceptionDetails } = await this.ask("Runtime.evaluate", how);
    if (exceptionDetails) throw new Error("The page cannot be asked about itself");
    return (result as { value: T }).value;
  }

  /** Asks the browser about the page. `silent`: what is wrong when no answer comes. */
  async ask(method: string, params: Fields = {}, ms = ANSWER_MS, silent: Error = new Hangs(SILENT)): Promise<Fields> {
    const { promise, resolve, reject } = Promise.withResolvers<Fields>();
    const late = Date.now() + ms;
    const check = () => {
      const why = this.#stopped();
      if (why !== undefined) reject(new Error(why));
      else if (Date.now() > late) reject(silent);
    };
    check();
    const checking = setInterval(check, TRY_MS);
    this.#process.send(method, params, this.#sessionId).then(resolve, (error: Error) => {
      check();
      reject(error);
    });
    return await promise.finally(() => clearInterval(checking));
  }
}

type Remote = RemoteValue & { objectId?: string };

const originOf = (url = "") => (URL.canParse(url) ? new URL(url).origin : "");
const pictureOf = (data: string): Picture => ({ type: "image", data, mimeType: "image/jpeg" });
