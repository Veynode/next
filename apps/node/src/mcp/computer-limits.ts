import { isLocalAddress, isOfSite } from "@veynode/protocol";

import type { Seen } from "./computer-seat";
import { CLOSED } from "./page-gate";

/** What stays the person's, whatever they let agents do with the apps of this computer. */
export type Kept = {
  /** Whether a page is Veynode's own. An agent could allow itself there what it is asked about. */
  isVeynode: (url: string) => boolean;
  /** The sites they keep from all agents. */
  closed: () => string[];
  /** The process of `vn desktop`, while that has its window. */
  windowPid: () => number | undefined;
};

/** Asks agent-desktop, and has what it answers. */
export type AskDesktop = (command: string, args: Record<string, unknown>) => Promise<unknown>;

export type Window = {
  id: string;
  app_name?: string;
  title?: string;
  pid?: number;
  is_focused?: boolean;
  visible?: boolean;
  minimized?: boolean;
};
type Part = { ref_id?: string; role?: string; value?: unknown; children?: Part[] };

/** Those that say in a field of their window where they are, or may do so, by any name that an app is known by. */
const BROWSER =
  /\b(safari|chrome|chromium|brave|edge|msedge|edgemac|firefox|arc|dia|opera|vivaldi|helium|zen|orion|librewolf|waterfox|floorp|duckduckgo|tor|comet|atlas|thebrowser|mozilla|epiphany|falkon)\b/i;
export const isBrowser = (app: string): boolean => BROWSER.test(app.replaceAll("_", " "));

/** Around a page, and not in it: a page can have fields of its own, with any address in them. */
const PAGE = /web|document/i;
const FIELD = /^(textfield|combobox)$/;
/** So deep the field is in a window, where groups that say nothing do not count. */
const FIELD_DEPTH = 8;
const READ_MS = 1500;
/** A window without such a field is looked through again after this long: it may have been in full screen. */
const AGAIN_MS = 30_000;

/** What is done with a window or an app as such, and with nothing in it. */
const AROUND =
  /^(launch|close_app|list_windows|resize_window|move_window|minimize|maximize|restore|permissions|clipboard_\w+)$/;
export const isInside = (command: string): boolean => !AROUND.test(command);

const OURS = "Veynode is only the person's to use. You may look at it, but not click, press or type in it";
const HIDDEN = "(The person keeps this page from agents)";

/**
 * Where in a browser an agent may not go: pages of Veynode, where it may only look, and the sites that the person keeps
 * from agents. agent-desktop knows no address of a page, so it is read in the browser's address field. That is a rail and
 * no wall: the page can be another one a moment later, and a browser may not say where it is. Then its title counts.
 * One for each seat, as a ref is good only there.
 */
export class Limits {
  readonly #kept: Kept;
  /** The address field of a window, by its id. Without a ref none was found, at that time. */
  readonly #fields = new Map<string, { ref: string | undefined; at: number }>();

  constructor(kept: Kept) {
    this.#kept = kept;
  }

  /** Whether anything is kept from an agent that does this. */
  isAny(acts: boolean): boolean {
    return acts || this.#kept.closed().length > 0;
  }

  /** Throws when the window is not for agents. `where` with an app alone: the one in front there. With nothing: all of them. */
  async check(ask: AskDesktop, { app, window_id }: Seen, acts: boolean): Promise<void> {
    if (!this.isAny(acts)) return;
    if (acts && app !== undefined) await this.checkApp(ask, app, window_id);
    if (app !== undefined && !isBrowser(app)) return;
    const windows = window_id === undefined ? await this.#windowsOf(ask, app) : [{ id: window_id }];
    for (const window of windows) {
      const why = await this.#whyNot(ask, window, acts, app);
      if (why !== undefined) throw new Error(why);
    }
  }

  /** Throws for the app that Veynode's own window is. */
  async checkApp(ask: AskDesktop, app: string, window_id?: string): Promise<void> {
    if (await this.#isOurs(ask, app, window_id)) throw new Error(OURS);
  }

  /** The same for pages whose addresses are known, as those of an app that is made of them. */
  checkPages(urls: string[]): void {
    for (const url of urls) {
      const why = this.#whyNotAt(url, "", true);
      if (why !== undefined) throw new Error(why);
    }
  }

  /** The title of a window says what is on its page. */
  async withoutTitles(ask: AskDesktop, windows: Window[]): Promise<Window[]> {
    if (!this.isAny(false)) return windows;
    const told: Window[] = [];
    for (const window of windows) {
      const isKept = isBrowser(window.app_name ?? "") && (await this.#whyNot(ask, window, false)) !== undefined;
      told.push(isKept ? { ...window, title: HIDDEN } : window);
    }
    return told;
  }

  /** Where its program has no name of its own, only the process tells. */
  async #isOurs(ask: AskDesktop, app: string, window_id: string | undefined): Promise<boolean> {
    if (/veynode/i.test(app)) return true;
    const pid = this.#kept.windowPid();
    if (pid === undefined || !/^electron(\.exe)?$/i.test(app)) return false;
    const windows = await listed(ask, app);
    const wanted = windows.filter(({ id }) => window_id === undefined || id === window_id);
    return wanted.length === 0 || wanted.some((window) => window.pid === pid);
  }

  async #windowsOf(ask: AskDesktop, app: string | undefined): Promise<Window[]> {
    const windows = await listed(ask, app);
    const seen = windows.filter(({ visible, minimized }) => visible !== false && !minimized);
    if (app === undefined) return seen.filter(({ app_name = "" }) => isBrowser(app_name));
    // The keys go to the one in front, and a look to the only one there is to see.
    const front = windows.filter(({ is_focused }) => is_focused);
    if (front.length === 0) return seen.length > 0 ? seen : windows;
    return seen.length === 1 && seen[0]!.id !== front[0]!.id ? [...front, ...seen] : front;
  }

  async #whyNot(ask: AskDesktop, window: Window, acts: boolean, app = window.app_name): Promise<string | undefined> {
    let title = window.title;
    const judge = async (text: string | undefined) => {
      if (!addressIn(text ?? "")) title ??= (await listed(ask, app)).find(({ id }) => id === window.id)?.title ?? "";
      return this.#whyNotAt(text ?? "", title ?? "", acts);
    };
    const known = this.#fields.get(window.id);
    if (known?.ref !== undefined) {
      const said = await ask("get", { ref_id: known.ref, property: "value", timeout_ms: READ_MS }).catch(
        () => undefined,
      );
      // An empty field says what was in it before, so what speaks against a window is read once more.
      if (said !== undefined && (await judge(textOf((said as { value?: unknown }).value))) === undefined)
        return undefined;
    } else if (known && Date.now() - known.at < AGAIN_MS) return await judge(undefined);
    return await judge(await this.#find(ask, window.id));
  }

  /** What the address field of a window says, which is found anew. */
  async #find(ask: AskDesktop, window_id: string): Promise<string | undefined> {
    const wanted = { window_id, max_depth: FIELD_DEPTH, timeout_ms: READ_MS };
    const { tree } = ((await ask("snapshot", wanted).catch(() => undefined)) ?? {}) as { tree?: Part };
    const fields = tree ? fieldsOf(tree) : [];
    const field = fields.find(({ value }) => addressIn(textOf(value))) ?? fields[0];
    this.#fields.delete(window_id);
    this.#fields.set(window_id, { ref: field?.ref_id, at: Date.now() });
    if (this.#fields.size > MOST_KNOWN) this.#fields.delete(this.#fields.keys().next().value!);
    return field && textOf(field.value);
  }

  /** `text`: as the browser shows its address. `title`: what is gone by when that is none. */
  #whyNotAt(text: string, title: string, acts: boolean): string | undefined {
    const url = addressIn(text);
    if (acts) {
      if (url ? this.#kept.isVeynode(url.href) : /veynode/i.test(title)) return OURS;
      // Without the scheme the port may be left out too, which alone tells the pages of this computer apart.
      if (url && isLocalAddress(url.href) && url.port === "" && !text.includes("://"))
        return `This browser does not say which page of ${url.hostname} it shows, and it may be Veynode, which is only the person's to use`;
    }
    const closed = this.#kept.closed().find((site) => (url ? isOfSite(url.hostname, site) : isNamed(title, site)));
    return closed === undefined ? undefined : `${closed}: ${CLOSED}`;
  }
}

const MOST_KNOWN = 200;
const listed = async (ask: AskDesktop, app: string | undefined): Promise<Window[]> => {
  const said = await ask("list_windows", app === undefined ? {} : { app });
  return Array.isArray(said) ? (said as Window[]) : [];
};
const textOf = (value: unknown): string => (typeof value === "string" ? value : "");

function fieldsOf({ role = "", children = [], ...part }: Part): Part[] {
  if (PAGE.test(role)) return [];
  return [...(FIELD.test(role) ? [part] : []), ...children.flatMap(fieldsOf)];
}

/** The address of a web page as a browser shows it: often without its scheme. Words that are looked for are none. */
export function addressIn(text: string): URL | undefined {
  const [first = ""] = text
    .replaceAll(/\p{Cf}/gu, "")
    .trim()
    .split(/[\s,]/, 1);
  const said = first.replace(/^(view-source|blob):/i, "");
  const url = URL.parse(/^[a-z][a-z\d+.-]*:\/\//i.test(said) ? said : `http://${said}`);
  if (!url || !/^https?:$/.test(url.protocol)) return undefined;
  return /[.:]/.test(url.host) || url.hostname === "localhost" ? url : undefined;
}

/** Whether a title speaks of a site: by its host, or by all the words in that but the last. */
function isNamed(title: string, site: string): boolean {
  const said = title.toLowerCase();
  const names = site
    .split(".")
    .slice(0, -1)
    .filter((name) => name.length >= 4);
  return said.includes(site) || (names.length > 0 && names.every((name) => said.includes(name)));
}
