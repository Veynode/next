import { addressOf, type Bench as BenchState, type BenchTab, type PageIcon } from "@veynode/protocol";

/** How long a closed tab can come back, as it was. */
const REOPEN_MS = 60_000;

/** `left`: the ids of those that stood before it, also of closed ones, which may be back first. */
type Closed = { tab: BenchTab; left: Set<string>; timer: Timer };

/** With the port: two dev servers are two sites. */
const siteOf = (url: string): string => (URL.canParse(url) ? new URL(url).host : "");

/** The tabs beside a session. */
export class Bench {
  #tabs: BenchTab[];
  #closed: Closed[] = [];
  readonly #onChange: (tabs: BenchTab[]) => void;
  readonly #onGone: (tab: BenchTab) => void;

  /** `onGone`: a closed tab cannot come back any more. */
  constructor(tabs: BenchTab[], onChange: (tabs: BenchTab[]) => void, onGone: (tab: BenchTab) => void = () => {}) {
    this.#tabs = tabs;
    this.#onChange = onChange;
    this.#onGone = onGone;
  }

  get state(): BenchState {
    return { tabs: this.#tabs, canReopen: this.#closed.length > 0 };
  }

  /** Also the closed ones that can come back. */
  get all(): BenchTab[] {
    return [...this.#tabs, ...this.#closed.map(({ tab }) => tab)];
  }

  /** Goes to the tab with this id, or adds it. `instead`: the blank tab whose place it takes. */
  open(tab: BenchTab, instead?: string): string {
    const isBlank = (one: BenchTab) => one.id === instead && one.kind === "blank";
    const there = this.#tabs.some(({ id }) => id === tab.id);
    if (there && !this.#tabs.some(isBlank)) return tab.id;
    // It is here again: the closed one has nothing to come back to.
    this.#forget((closed) => closed.tab.id === tab.id);
    if (there) this.#set(this.#tabs.filter((one) => !isBlank(one)));
    else if (this.#tabs.some(isBlank)) this.#set(this.#tabs.map((one) => (isBlank(one) ? tab : one)));
    else this.#set([...this.#tabs, tab]);
    return tab.id;
  }

  /** Opens a tab for a web page. An address that has one already goes there. */
  openWeb(url = "", instead?: string): string {
    // As the browser writes it, once it is there.
    const address = url && addressOf(url);
    const there = this.#tabs.find((tab) => tab.kind === "web" && address !== "" && tab.url === address);
    return this.open(there ?? { id: `web-${crypto.randomUUID()}`, kind: "web", url: address }, instead);
  }

  /** The page of a tab is at another address now. Its icon stays while that is the same site. */
  moveWeb(id: string, url: string, title: string): void {
    this.change(id, (tab) => {
      // The page of a sign-in that has ended says so a moment later, with what the service gave in its address.
      if (tab.kind !== "web" || (tab.signIn && tab.signIn.is !== "going")) return tab;
      const { icon, ...rest } = tab;
      return { ...rest, url, title, ...(icon !== undefined && siteOf(url) === siteOf(tab.url) && { icon }) };
    });
  }

  /** Null: the page has none. */
  setIcon(id: string, icon: PageIcon | null): void {
    const tab = this.all.find((one) => one.id === id);
    // Each device that shows the page anew says it once more.
    if (tab?.kind !== "web" || tab.icon?.png === icon?.png) return;
    const { icon: _, ...rest } = tab;
    this.change(id, () => ({ ...rest, ...(icon !== null && { icon }) }));
  }

  close(ids: string[]): void {
    const closed = this.#tabs.flatMap((tab, at) => (ids.includes(tab.id) ? [{ tab, at }] : []));
    if (closed.length === 0) return;
    for (const { tab, at } of closed) {
      // There is nothing in it to come back to.
      if (tab.kind === "blank") continue;
      const timer = setTimeout(() => {
        this.#forget((one) => one.tab.id === tab.id);
        this.#onChange(this.#tabs);
        this.#onGone(tab);
      }, REOPEN_MS);
      const before = this.#closed.flatMap((one) => (one.left.has(tab.id) ? [] : [one.tab]));
      const left = new Set([...this.#tabs.slice(0, at), ...before].map(({ id }) => id));
      this.#closed.push({ tab, left, timer });
    }
    this.#set(this.#tabs.filter(({ id }) => !ids.includes(id)));
  }

  /** A tab comes from another bench. */
  take(tab: BenchTab): string {
    this.#forget((closed) => closed.tab.id === tab.id);
    this.#set([...this.#tabs.filter(({ id }) => id !== tab.id), tab]);
    return tab.id;
  }

  /** Takes a tab away for good, closed or not. */
  drop(id: string): void {
    if (!this.all.some((tab) => tab.id === id)) return;
    this.#forget(({ tab }) => tab.id === id);
    this.#set(this.#tabs.filter((tab) => tab.id !== id));
  }

  /** A tab that another device has closed meanwhile stays closed. */
  move(id: string, to: number): void {
    const tab = this.#tabs.find((one) => one.id === id);
    if (tab) this.#set(this.#tabs.filter((one) => one !== tab).toSpliced(to, 0, tab));
  }

  /** A tab says something else of itself now, closed or not. */
  change(id: string, to: (tab: BenchTab) => BenchTab): void {
    const changed = (tab: BenchTab) => (tab.id === id ? to(tab) : tab);
    this.#closed = this.#closed.map((one) => ({ ...one, tab: changed(one.tab) }));
    this.#set(this.#tabs.map(changed));
  }

  /** `id`: not the one that was closed last, but this one. It may never have been closed, or be back already. */
  reopen(id?: string): string {
    if (id !== undefined && this.#tabs.some((tab) => tab.id === id)) return id;
    const last = id === undefined ? this.#closed.at(-1) : this.#closed.find(({ tab }) => tab.id === id);
    if (!last)
      throw new Error(
        id === undefined ? "There is no closed tab to reopen" : "This tab is gone. It could come back for a minute",
      );
    this.#forget((one) => one === last);
    const at = this.#tabs.findLastIndex((tab) => last.left.has(tab.id)) + 1;
    this.#set(this.#tabs.toSpliced(at, 0, last.tab));
    return last.tab.id;
  }

  end(): void {
    this.#forget(() => true);
  }

  #forget(which: (closed: Closed) => boolean): void {
    this.#closed = this.#closed.filter((closed) => {
      if (!which(closed)) return true;
      clearTimeout(closed.timer);
      return false;
    });
  }

  #set(tabs: BenchTab[]): void {
    this.#tabs = tabs;
    this.#onChange(tabs);
  }
}
