import { demo } from "../node/node";
import { $, $$, root, small, touch } from "./dom";

/** The app in a frame: `demo/build.ts` makes it. */
type AppWindow = Window & typeof globalThis & { __go?: (path: string) => void };
export type Live = {
  id: string;
  /** What it shows: a key of `PATHS`. */
  key: string;
  /** What the frame was last sent to. */
  at?: string;
  el: HTMLElement;
  img: HTMLImageElement;
  zone: Element;
  isPhone: boolean;
  w: number;
  h: number;
  frame: HTMLIFrameElement | null;
  isNear: boolean;
  /** A finger may use it. */
  isOpen: boolean;
  /** Somebody has pressed something in it. */
  isUsed: boolean;
  /** Somebody wants to use it, and not only to see it. */
  isWanted: boolean;
};

const PATHS: Record<string, string> = {
  publish: "/s/publish",
  overview: "/overview",
  home: "/",
  desk: "/s/tide/computers/linux",
  grid: "/s/tide/bench?tab=git",
  across: small ? "/s/across" : "/s/across/bench?tab=screen-linux",
};
for (const k of ["web-1", "git", "app-ios", "app-android"])
  PATHS[k.replace(/^app-|-1$/g, "")] = `/s/tide/bench?tab=${k}`;
for (const k of ["scene", "music", "shader", "plan", "ios", "android"])
  PATHS[`app-${k}`] = `/tabs?tab=${demo.global()}:app-${k}`;

const all: Live[] = $$("[data-live]").map((el) => {
  const id = el.dataset.live!;
  const isPhone = el.classList.contains("tall");
  const [w, h] = isPhone
    ? [390, 844]
    : small && (id === "apps" || id === "across")
      ? [390, 640]
      : // Between a phone and a desktop: three computers beside each other, and still to be read.
        small && id === "overview"
        ? [720, 820]
        : id === "across"
          ? [1440, 790]
          : [1440, 900];
  return {
    id,
    key: (id === "apps" ? "app-" : "") + el.dataset.key,
    el,
    img: $<HTMLImageElement>("img", el),
    zone: el.closest(".scene,section")!,
    isPhone,
    w,
    h,
    frame: null,
    isNear: false,
    isOpen: false,
    isUsed: false,
    isWanted: false,
  };
});
export const lives = Object.fromEntries(all.map((l) => [l.id, l])) as Record<string, Live>;
/** Not in a window as narrow as a phone's: that shows it on the phone. */
const canRun = (l: Live) => l.isPhone || l.w < 1440 || !small;

const appIn = (l: Live) => l.frame?.contentWindow as AppWindow | null | undefined;
const isReady = (l: Live) => l.el.classList.contains("ready");
export const pathOf = (l: Live) => appIn(l)?.location.pathname;

const pictureOf = (l: Live, key: string) => {
  const size = l.w < 500 ? "phone" : l.w < 900 ? "mid" : "wide";
  return `/pictures/${root.dataset.theme}-${size}-${key}.webp`;
};
const picture = (l: Live) => (l.img.src = pictureOf(l, l.key));
/** What else each of them shows on the way through the page: it is there before its turn. */
const NEXT: Record<string, string[]> = {
  bench: ["git", "ios", "android"],
  "bench-phone": ["git", "ios", "android"],
  hand: ["web", "ios", "grid"],
  pwa: ["publish"],
};
const fetched = new Set<string>();
const fetchNext = (l: Live) => {
  for (const key of NEXT[l.id] ?? []) {
    const url = pictureOf(l, key);
    if (!canRun(l) || fetched.has(url)) continue;
    fetched.add(url);
    new Image().src = url;
  }
};
const fit = (l: Live) => {
  if (l.frame) l.frame.style.transform = `scale(${l.el.clientWidth / l.w})`;
};
const write = (w: AppWindow, field: HTMLTextAreaElement, words: string) => {
  Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype, "value")!.set!.call(field, words);
  field.setSelectionRange(words.length, words.length);
  field.dispatchEvent(new w.Event("input", { bubbles: true }));
};
/** An @ in the empty field: the computers to choose from open over it. */
const nameOne = (l: Live) => {
  const w = appIn(l);
  const field = w?.document.querySelector<HTMLTextAreaElement>("textarea");
  if (!w || !field || field.value) return !!field;
  write(w, field, "@");
  return true;
};
/** Before something is asked by a button of the page: what waits in the field would lie over the answer. */
export const clearField = (l: Live) => {
  const w = appIn(l);
  const field = w?.document.querySelector<HTMLTextAreaElement>("textarea");
  if (w && field?.value === "@") write(w, field, "");
};
/** The grid of tabs has no address: the button is pressed that opens it. */
const settle = (l: Live) => {
  if (l.key === "across" && !demo.isAcross()) {
    const timer = setInterval(() => nameOne(l) && clearInterval(timer), 100);
    return void setTimeout(() => clearInterval(timer), 3000);
  }
  if (l.key !== "grid") return;
  let n = 0;
  const timer = setInterval(() => {
    const button = l.frame?.contentDocument?.querySelector<HTMLElement>("[aria-label^='All tabs']");
    button?.click();
    if (button || ++n > 30) clearInterval(timer);
  }, 100);
};
/** The app hears of another theme from the storage. Should it have missed that, it is told. */
const wear = (l: Live) => {
  const w = appIn(l);
  const { theme } = root.dataset;
  const its = w?.document.documentElement;
  if (!w || !its || its.classList.contains("dark") === (theme === "dark")) return;
  const change = { key: "veynode-demo-theme", newValue: JSON.stringify(theme), storageArea: w.localStorage };
  w.dispatchEvent(new w.StorageEvent("storage", change));
};

/**
 * Under a finger a frame would hold the scroll: it takes part once it is tapped, and most are not even there before. A
 * wide one has a way out.
 */
const cover = (l: Live) => {
  if (!canRun(l) || $(".tap", l.el)) return;
  const lid = document.createElement("button");
  l.isOpen = false;
  if (l.frame) l.frame.style.pointerEvents = "none";
  lid.className = "tap";
  lid.innerHTML = "<span>Tap to try it</span>";
  l.el.append(lid);
  lid.addEventListener("click", () => {
    l.isOpen = true;
    if (l.frame) l.frame.style.pointerEvents = "";
    want(l);
    lid.remove();
    if (l.isPhone) return;
    const done = Object.assign(document.createElement("button"), { className: "done btn", textContent: "Done" });
    const end = () => {
      eye.disconnect();
      done.remove();
      if (l.frame && l.isOpen) cover(l);
    };
    const eye = new IntersectionObserver((seen) => {
      if (!seen.at(-1)!.isIntersecting) end();
    });
    done.addEventListener("click", end);
    document.body.append(done);
    eye.observe(l.el);
  });
};

function mount(l: Live) {
  if (l.frame || !canRun(l)) return;
  if (l.key === "across") {
    demo.bringAcross();
    // On the phone the chat stays: there the question to answer is in it.
    if (!small) demo.onUse = (tab) => appIn(l)?.__go?.(`/s/across/bench?tab=${tab}`);
  }
  const frame = (l.frame = document.createElement("iframe"));
  frame.title = l.el.getAttribute("aria-label")!;
  frame.width = String(l.w);
  frame.height = String(l.h);
  const to = PATHS[l.key]!;
  frame.src = `/demo/start?theme=${root.dataset.theme}&${l.isPhone ? "on=phone&" : ""}to=${encodeURIComponent(to)}`;
  l.at = l.key;
  l.img.after(frame);
  fit(l);
  const wait = setInterval(() => {
    if (l.frame !== frame) return clearInterval(wait);
    const w = appIn(l);
    if (!w?.__go || !w.document.querySelector("[data-pane],[data-slot=computers]")) return;
    // Its first picture with the logo is not for here.
    if (w.document.querySelector("[data-slot=splash]")) return;
    clearInterval(wait);
    // Until it is seen it may be asked for something else, and then goes there first.
    const show = () => {
      if (l.frame !== frame) return;
      if (l.at !== l.key) w.__go!(PATHS[l.key]!);
      const at = (l.at = l.key);
      settle(l);
      wear(l);
      setTimeout(
        () => {
          if (l.key !== at) return show();
          wear(l);
          l.el.classList.add("ready");
        },
        at === "grid" ? 900 : 500,
      );
    };
    show();
  }, 120);
  if (touch && !l.isOpen) frame.style.pointerEvents = "none";
}

function unmount(l: Live) {
  if (!l.frame) return;
  l.frame.remove();
  l.frame = null;
  l.isOpen = l.isWanted = false;
  l.el.classList.remove("ready");
  if (touch) cover(l);
}

/**
 * Somebody is about to use it: the app starts, and then what shows the same beside it. To start takes the page's own
 * thread for a fifth of a second and more, so nothing starts only because it is near.
 */
export const want = (l: Live) => {
  l.isWanted = true;
  mount(l);
  for (const other of all)
    if (other !== l && other.zone === l.zone && !other.frame) setTimeout(() => l.frame && mount(other), 900);
};

/** Shows something else in it. `again`: also when it is what it showed last, as somebody may have gone elsewhere in it. */
export const turn = (l: Live, key: string, again = false) => {
  if (l.key === key && !again) return;
  l.key = key;
  picture(l);
  const w = appIn(l);
  if (!w?.__go || !isReady(l)) return;
  l.at = key;
  w.__go(PATHS[key]!);
  settle(l);
};

/** The pictures of the app follow the page, and the app does. */
export const dress = () => {
  const { theme } = root.dataset;
  const page = document.querySelector<HTMLImageElement>(".saf .page");
  if (page) page.src = `/pictures/${theme}-phone-home.webp`;
  try {
    localStorage.setItem("veynode-demo-theme", JSON.stringify(theme));
  } catch {}
  for (const l of all) {
    picture(l);
    setTimeout(() => wear(l), 200);
  }
};

/** A frame is there while its part of the page is near, and gone when that is far. */
export function startFrames() {
  dress();
  new ResizeObserver(() => all.forEach(fit)).observe(document.body);
  // Another tab of this page may wear the other theme, and the frames hear of it too.
  window.addEventListener("storage", (e) => {
    if (e.key === "veynode-demo-theme") setTimeout(() => all.forEach(wear), 60);
  });
  addEventListener("demo-used", (e) => {
    for (const l of all) if (l.frame?.contentWindow === (e as CustomEvent).detail) l.isUsed = true;
  });

  // Most wait for a hand. What moves by itself starts once somebody has stopped to look at it.
  let scrolled = 0;
  let isMoving = false;
  let rest = 0;
  // While the page moves, no frame is under the mouse: the browser then scrolls by itself, and asks no app first.
  const letThrough = (isThrough: boolean) => {
    if (touch || isMoving === isThrough) return;
    isMoving = isThrough;
    for (const l of all)
      if (l.frame && l.frame !== document.activeElement) l.frame.style.pointerEvents = isThrough ? "none" : "";
  };
  addEventListener(
    "scroll",
    () => {
      scrolled = performance.now();
      letThrough(true);
      clearTimeout(rest);
      rest = window.setTimeout(letThrough, 120, false);
    },
    { passive: true },
  );
  const inView = new Set<Live>();
  const byItself = all.filter(({ id }) => id === "hand" || (id === "apps" && !touch));
  const look = new IntersectionObserver(
    (seen) => {
      for (const { target, isIntersecting } of seen) {
        const l = byItself.find(({ el }) => el === target)!;
        if (isIntersecting) inView.add(l);
        else inView.delete(l);
      }
    },
    { rootMargin: "-25% 0px" },
  );
  for (const l of byItself) look.observe(l.el);
  setInterval(() => {
    if (document.hidden || performance.now() - scrolled < 900) return;
    for (const l of inView) if (l.isNear && !l.frame) return mount(l);
  }, 250);

  const near = new IntersectionObserver(
    (seen) => {
      for (const { target, isIntersecting } of seen)
        for (const l of all) {
          if (l.zone !== target) continue;
          l.isNear = isIntersecting;
          if (!isIntersecting) unmount(l);
          else {
            fetchNext(l);
            if (touch) cover(l);
            else fetchApp();
          }
        }
    },
    { rootMargin: "90% 0px" },
  );
  const watch = () => new Set(all.map((l) => l.zone)).forEach((zone) => near.observe(zone));
  if (document.readyState === "complete") watch();
  else addEventListener("load", watch);
  if (touch) return;
  // A mouse that lies still while the page goes by under it wants nothing: only one that is moved is a hand that comes.
  let [x, y] = [NaN, NaN];
  window.addEventListener(
    "pointermove",
    (e) => {
      const isStill = e.screenX === x && e.screenY === y;
      [x, y] = [e.screenX, e.screenY];
      if (isStill) return;
      letThrough(false);
      if (performance.now() - scrolled < 200) return;
      const l = all.find(({ el }) => el.contains(e.target as Node));
      if (l && !l.frame) want(l);
    },
    { passive: true },
  );
}

/** The app is in the cache when a hand comes, and has not run yet. */
let isFetched = false;
function fetchApp() {
  if (isFetched) return;
  isFetched = true;
  requestIdleCallback?.(async () => {
    const page = await (await fetch("/demo/start", { priority: "low" })).text();
    for (const [, href] of page.matchAll(/(?:src|href)="(\/demo\/assets\/[^"]+)"/g))
      document.head.append(Object.assign(document.createElement("link"), { rel: "prefetch", href }));
  });
}

/** Whether a finger may show itself on it: it shows the desktop, and nobody is using it. */
export const isIdle = (l: Live) =>
  l.key === "desk" && isReady(l) && !l.isUsed && l.isNear && l.el.getBoundingClientRect().top < innerHeight;
