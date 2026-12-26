import { type BenchTab, isLocalAddress } from "@veynode/protocol";

import type { Bench } from "../bench";
import type { PageLook } from "../bench/web/look";
import type { WebPages } from "../bench/web/pages";
import type { Ask, Consent, Need } from "./consent";
import { type Pointer, POINTER_COLOR } from "./computer-seat";

/** The web pages in the tabs of a session, and the person who lets its agent see and use them. */
export type PageUser = {
  web: Pick<
    WebPages,
    "isOpen" | "isClosed" | "isYours" | "look" | "lookApart" | "reload" | "act" | "asks" | "answer" | "reach"
  > &
    Partial<Pick<WebPages, "agentBrowser" | "film" | "develop">>;
  /** The folder of the session, where files go that an agent has made of a page. */
  cwd: string;
  /** Keeps a file with the chat, such as a video of a page, and says its address. */
  keep?: (name: string, data: Uint8Array) => string;
  /** Of Veynode's own, where the other chats are. */
  isVeynode: (url: string) => boolean;
  consent: Consent;
  ask: Ask;
  /** The person does something by hand in this tab now, such as a sign-in. */
  isTaken: (tabId: string) => boolean;
  /** The agent has opened this tab, which was not there before. */
  onOpen?: (tabId: string) => void;
  /** The agent does something in the page of this tab, and does not only look at it. */
  onUse?: (tabId: string) => void;
  /** How the person sees in the page who does something there. */
  pointer: Pointer;
};

export const whoOf = ({ id, name, color = POINTER_COLOR }: Pointer) => ({ name, color, agent: id });

/** An agent gives up after a minute, and a page has to be there first. */
const ANSWER_MS = 40_000;

export const CLOSED = "The person keeps this site from all agents. Do not ask for it, go on without it";

/** What the person has allowed for one call, and until when it can wait for them. */
export type Call = { allowed: Set<string>; until: number };
export const begin = (): Call => ({ allowed: new Set(), until: Date.now() + ANSWER_MS });
export const leftOf = ({ until }: Call): number => Math.max(until - Date.now(), 0);

/**
 * What the person lets the agent see, or use (`acts`), in a tab. `all`: it does what it wants there, with agent-browser.
 * A page of this computer is what agents build. Any other can have in it what only the person is to see, for they may be
 * signed in there. In their own browser they are, so nothing in it is free, and what they allowed elsewhere does not
 * count there.
 */
export function gateOf(
  { web, consent, ask, isVeynode }: PageUser,
  call: Call,
  tab: string,
  acts: boolean | "all" = false,
) {
  const isOurs = (url: string) => {
    const by = madeBy(url);
    return isLocalAddress(by) && !isVeynode(by) && !web.isYours(tab);
  };
  const isFree = (url: string) => isOurs(url) || call.allowed.has(siteOf(url));
  const allow = async (url: string) => {
    // It could allow itself there whatever it is asked about.
    if (acts && isVeynode(madeBy(url))) throw new Error("Veynode's own pages are only the person's to use");
    if (isOurs(url)) return;
    // Also one that they allowed before, in this chat or for this call.
    if (web.isClosed(new URL(madeBy(url)).hostname)) throw new Error(`${siteOf(url)}: ${CLOSED}`);
    if (isFree(url)) return;
    const site = siteOf(url);
    // Who may use it may see it.
    const isYours = web.isYours(tab);
    const [all, some] = [controlling(site, isYours), using(site, isYours)];
    const usual = acts || consent.has(some.id) ? some : reading(site, isYours);
    const need = acts === "all" || consent.has(all.id) ? all : usual;
    await consent.get(ask, need, leftOf(call));
    call.allowed.add(site);
  };
  /** Where the page is, once that is allowed. It goes on while the person thinks about it. */
  const enter = async (look: PageLook) => {
    let there = await look.where();
    while (!isFree(there.url)) {
      await allow(there.url);
      there = await look.where();
    }
    return there;
  };
  /** Whether the agent may see all that is on the page now, without a question. */
  const isSeen = async (look: PageLook): Promise<boolean> => {
    const isYours = web.isYours(tab);
    const has = (url: string) => {
      if (isFree(url)) return true;
      const site = siteOf(url);
      const needs = [reading(site, isYours), using(site, isYours), controlling(site, isYours)];
      return !web.isClosed(new URL(madeBy(url)).hostname) && needs.some(({ id }) => consent.has(id));
    };
    const { url } = await look.where();
    const frames = has(url) ? await look.frames() : [];
    return has(url) && frames.every((one) => isOwn(one) || has(one) || siteOf(one) === siteOf(url));
  };
  return { isOurs, isFree, allow, enter, isSeen };
}

/** Has one call after another do something in a tab, whichever tool it is of. */
export type InTurn = <T>(tab: string, does: () => Promise<T>) => Promise<T>;
/** Two at once would press in what the other one has just opened. */
export function inTurns(): InTurn {
  const last = new Map<string, Promise<unknown>>();
  return (tab, does) => {
    const turn = (last.get(tab) ?? Promise.resolve()).then(does);
    last.set(
      tab,
      turn.catch(() => {}),
    );
    return turn;
  };
}

/** A page can make another one by itself, which is as much its own: `blob:https://example.com/…`. */
export const madeBy = (url: string) =>
  url.startsWith("blob:") && URL.canParse(new URL(url).origin) ? new URL(url).origin : url;
/** One without a host, such as a file, is a site by itself. */
export const siteOf = (url: string): string => new URL(madeBy(url)).host || url.replace(/#.*/s, "");
/** What a page writes into a frame by itself, or a frame that has nothing in it yet: that one's address is `:`. */
export const isOwn = (url: string): boolean => !URL.canParse(url) || url.startsWith("about:");

/** In Details the browser stands by itself, or a phone would cut it off behind a long name. */
const onSite = (id: string, does: string, site: string, isYours: boolean) => {
  const title = `${does} ${nameOf(site)}`;
  return {
    ...{ id, once: true, about: "site" as const, title: isYours ? `${title} in your own browser` : title },
    always: { id, title, site: site.replace(/:\d+$/, ""), ...(isYours && { isYours }) },
  };
};
const reading = (site: string, isYours: boolean): Need => ({
  ...onSite(isYours ? `yours ${site}` : site, "Read", site, isYours),
  text: `The agent wants to see the pages of ${nameOf(site)} that are open in the tabs here, with all that is on them for you ${isYours ? "in your own browser, where you may be signed in" : "when you are signed in there"}.`,
  bypassed: true,
});
const using = (site: string, isYours: boolean): Need => ({
  ...onSite(`use ${isYours ? "yours " : ""}${site}`, "Use", site, isYours),
  text: `The agent wants to see the pages of ${nameOf(site)} that are open in the tabs here, and to click, scroll and type in them, as you ${isYours ? "in your own browser, with your accounts" : "when you are signed in there"}. Before it buys, sends, publishes or deletes something it asks you again.`,
  bypassed: true,
});
const controlling = (site: string, isYours: boolean): Need => ({
  ...onSite(`all ${isYours ? "yours " : ""}${site}`, "Control", site, isYours),
  text: `The agent wants to do anything in the pages of ${nameOf(site)} that are open in the tabs here: read all of them, run scripts, click and type, as you ${isYours ? "in your own browser, with your accounts" : "when you are signed in there"}. It does not ask you again before it buys, sends or deletes something.`,
  bypassed: true,
});
export const nameOf = (site: string): string => (site.length > 100 ? `${site.slice(0, 100)}…` : site);

export function webTabOf(bench: Bench, id: string, isTaken = (_id: string) => false): BenchTab & { kind: "web" } {
  const tab = bench.state.tabs.find((one) => one.id === id);
  if (tab?.kind !== "web") throw new Error("There is no web tab with this id. list_tabs has those there are");
  // It could see there what they write.
  if (isTaken(id))
    throw new Error(
      "The person does something by hand in this tab. End your turn: their next message says how it went",
    );
  return tab;
}
