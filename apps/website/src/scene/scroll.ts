import type { StickerName } from "../parts/Sticker";
import { $, $$, moves, scrollInto } from "./dom";
import { lives, pathOf, turn } from "./frames";
import { add, hide, layerIn, put, readLayers } from "./fly";
import { startLamp } from "./lamp";
import { isSeen, startLoop, through } from "./loop";
import { back, clamp, ease, middle, mix, part } from "./maths";
import { HAND } from "./parts";

const NARROW = 900;
const isNarrow = () => innerWidth < NARROW;

const bench = $("#bench");
const tabs = $$("[role=tab]");
let shown = 0;
const show = (n: number) => {
  if (n === shown) return;
  shown = n;
  tabs.forEach((tab, i) => {
    tab.setAttribute("aria-selected", String(i === n));
    tab.tabIndex = i === n ? 0 : -1;
  });
  for (const id of ["bench", "bench-phone"]) turn(lives[id]!, tabs[n]!.dataset.t!);
};
/** Where in the scroll each tab is: a press on one goes there, so that both always agree. */
const TAB_AT = [0.16, 0.38, 0.62, 0.88];
/** `isHere`: stay when it is the one that is shown. */
export const goToTab = (n: number, isHere = false) => {
  for (const id of ["bench", "bench-phone"]) turn(lives[id]!, tabs[n]!.dataset.t!, n === shown);
  if (isHere && n === shown) return;
  if (!moves) return show(n);
  scrollInto(bench, TAB_AT[n]!);
};
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => goToTab(i));
  tab.addEventListener("keydown", ({ key }) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[key];
    if (by === undefined) return;
    const n = (i + by + tabs.length) % tabs.length;
    goToTab(n);
    tabs[n]!.focus({ preventScroll: true });
  });
});

/**
 * The stickers around the two large headings. x, y: from the middle, in halves of the screen. size: at 1440 px.
 * band: on a phone they lie in two bands, so far above what is written, and so far under it.
 */
const RING = {
  globe: { x: -0.79, y: -0.52, size: 120, turn: -14, band: [-0.76, -40] },
  git: { x: 0.79, y: -0.52, size: 112, turn: 12, band: [0.76, -40] },
  swift: { x: 0.62, y: 0.6, size: 118, turn: 9, band: [0.7, 54] },
  laptop: { x: -0.62, y: 0.6, size: 150, turn: -9, band: [-0.7, 54] },
  server: { x: -0.94, y: 0.08, size: 104, turn: 7, band: [-0.24, 46] },
  mini: { x: 0.94, y: 0.08, size: 112, turn: -8, band: [0.24, 50] },
  terminal: { x: -0.4, y: -0.9, size: 96, turn: 8, band: [-0.27, -62] },
  folder: { x: 0.4, y: -0.9, size: 100, turn: -9, band: [0.27, -62] },
  key: { x: -0.88, y: 0.86, size: 84, turn: 16, band: [-0.36, 108] },
  plug: { x: 0.9, y: 0.86, size: 84, turn: -14, band: [0.32, 110] },
  gear: { x: -0.24, y: 0.92, size: 78, turn: 10, band: [-0.8, 116] },
  kotlin: { x: 0.22, y: 0.9, size: 90, turn: -8, band: [0.78, 118] },
} satisfies Partial<Record<StickerName, object>>;
type InRing = keyof typeof RING;
const NAMES = Object.keys(RING) as InRing[];
/** Around the last heading there is a Dock too, and no room for these under it. */
const AT_END = NAMES.filter((name) => name !== "gear" && name !== "kotlin");
/** Those that become the tabs, in their order. */
const DOCKED: InRing[] = ["globe", "git", "swift", "kotlin"];
const PCS = ["laptop", "server", "mini"] as const;

export function startScroll() {
  const [hero, end, stage] = [$("#hero"), $("#end"), $(".stage")];
  const [pcs, names, board] = [$("#computers"), $(".names"), $(".board")];
  const away = $("#away");
  const phone = $(".phone", stage);
  const slots = $$(".slot");
  const belts = $$(".belt div");
  const belt = $(".belt");
  const steps = $$(".steps li");
  const [starts, ends] = [$$("[data-from]"), $$(".board [data-to]")];

  for (const name of NAMES) {
    add(name, name);
  }
  for (const name of AT_END) add(`end-${name}`, name);
  const overBoard = layerIn($(".pin", pcs));
  for (const name of PCS) add(`pc-${name}`, name, overBoard);

  const born = performance.now();
  let step = 0;
  const pointer = { x: 0, y: 0 };
  const lamps = [startLamp(hero), startLamp(end)];
  const lean = { x: 0, y: 0 };
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      pointer.x = e.clientX / innerWidth - 0.5;
      pointer.y = e.clientY / innerHeight - 0.5;
    },
    { passive: true },
  );

  type Words = { box: DOMRect; above: number; under: number };
  const read = (words: HTMLElement): Words => ({
    box: words.getBoundingClientRect(),
    above: $("h1,h2", words).getBoundingClientRect().top,
    under: words.lastElementChild!.getBoundingClientRect().bottom,
  });
  /** Draws the stickers of the heading that is seen again, where nothing but they moves: it asks the page nothing. */
  let rest: ((now: number) => void) | null = null;
  let rested = 0;

  /**
   * `arrive`: how far the nth has come from outside. `leave`: how far the page is past them, and `tabs` then the places
   * that some of them go to.
   */
  function ring(
    prefix: "" | "end-",
    { box, above, under }: Words,
    now: number,
    arrive: (n: number) => number,
    leave = 0,
    places: Partial<Record<InRing, { n: number; box: DOMRect }>> | null = null,
  ) {
    const narrow = isNarrow();
    const [cx, cy] = middle(box);
    const halfW = Math.min(innerWidth / 2, 820);
    const halfH = Math.min(box.height, innerHeight) / 2;
    const k = narrow ? 0.56 : clamp(Math.min(innerWidth / 1440, innerHeight / 860), 0.7, 1.15);
    (prefix ? AT_END : NAMES).forEach((name, n) => {
      const { x, y, size, turn, band } = RING[name];
      const [bandX, bandY] = band as [number, number];
      const here = clamp(arrive(n));
      const depth = 0.5 + size / 150;
      const bob = Math.sin(now / 1100 + n * 1.7) * 5;
      const side = n % 2 ? 1 : -1;
      let X = cx + (narrow ? bandX * halfW : x * halfW * 0.93) + lean.x * 46 * depth;
      let Y = narrow
        ? (bandY < 0 ? above : under) + bandY + bob * 0.6
        : cy + y * halfH * 0.92 + bob + lean.y * 36 * depth;
      // In a low window the upper ones would lie on the words.
      if (!narrow && y < -0.7) Y = Math.min(Y, above - (size * k) / 2 - 14);
      let Z = size * k * Math.max(0, back(here));
      let R = turn + Math.sin(now / 1500 + n) * 2.5;
      if (prefix) {
        X = mix(cx + (X - cx) * 2.6, X, here);
        if (!narrow) Y = mix(cy + (Y - cy) * 1.9, Y, here);
        R += (1 - here) * 220 * side;
      }
      const slot = places?.[name];
      if (slot) {
        const q = ease(part(leave, 0.1 + slot.n * 0.08, 0.7 + slot.n * 0.08));
        const [slotX, slotY, slotW] = middle(slot.box);
        X = mix(X, slotX, q) + Math.sin(q * Math.PI) * 90 * side * k;
        Y = mix(Y, slotY, q);
        // There the tab has its own, which goes with it.
        Z = q === 1 ? 0 : mix(Z, slotW, q);
        R = mix(R, side * 360 - 5, q);
        slots[slot.n]!.classList.toggle("in", q === 1);
      } else if (places && leave > 0) {
        const far = leave * leave;
        X += (narrow ? bandX : x) * far * innerWidth * 0.55;
        Y -= far * innerHeight * (0.15 + depth * 0.35);
        R += leave * 130 * side;
      }
      put(prefix + name, X, Y, Z, R);
    });
  }

  /** The start, and the tabs its stickers become. */
  function drawBench(box: DOMRect, now: number) {
    const h = innerHeight;
    rest = null;
    readLayers();
    if (box.bottom <= 0) return NAMES.forEach(hide);
    const p = through(box);
    const words = read(hero);
    const { top } = words.box;
    const places = Object.fromEntries(DOCKED.map((name, n) => [name, { n, box: slots[n]!.getBoundingClientRect() }]));
    rest = (now) => ring("", words, now, (n) => (now - born - 150 - n * 55) / 520, clamp(-top / (h * 0.95)), places);
    rest(now);
    const up = ease(clamp((h * 0.9 - box.top) / (h * 0.95)));
    stage.style.transform = `rotateX(${mix(38, 0, up)}deg) scale(${mix(0.8, 1, up)})`;
    const come = back(part(p, 0.02, 0.16));
    // On a phone it is all there is, and comes up with the stage.
    const narrow = isNarrow();
    phone.style.transform = narrow
      ? ""
      : `translate3d(${mix(70, 0, come)}%,${mix(40, 0, come)}%,0) rotate(${mix(16, 0, come)}deg)`;
    phone.style.opacity = narrow ? "1" : String(part(p, 0.01, 0.07));
    show(p < 0.27 ? 0 : p < 0.5 ? 1 : p < 0.75 ? 2 : 3);
  }

  /** Three computers find their places. */
  function drawComputers(box: DOMRect) {
    if (!isSeen(box)) return PCS.forEach((name) => hide(`pc-${name}`));
    const p = through(box);
    const up = ease(part(p, 0.18, 0.62));
    const narrow = isNarrow();
    const fade = String(1 - part(p, 0.2, 0.38));
    names.style.opacity = narrow ? "1" : fade;
    names.style.transform = narrow ? "" : `translate3d(0,${-up * 18}vh,0)`;
    names.style.visibility = !narrow && p > 0.4 ? "hidden" : "visible";
    for (const one of $$(".row div,.lead", names)) one.style.opacity = narrow ? fade : "1";
    board.style.transform = `translate3d(0,${mix(105, 0, up)}vh,0) rotate(${mix(-7, 0, up)}deg)`;
    const overview = lives.overview!;
    // They mark the computers' pictures, so they are there only while those are.
    const isThere = !overview.isUsed && /(overview|\/)$/.test(pathOf(overview) ?? "/overview");
    PCS.forEach((name, n) => {
      const g = ease(part(p, 0.2 + n * 0.05, 0.62 + n * 0.06));
      const [ax, ay, aw] = middle(starts[n]!.getBoundingClientRect());
      const [bx, by, bw] = middle(ends[n]!.getBoundingClientRect());
      const pop = back(part(-box.top / innerHeight, -0.55 + n * 0.1, -0.2 + n * 0.1));
      const land = 1 + Math.sin(part(p, 0.62 + n * 0.06, 0.74 + n * 0.06) * Math.PI) * 0.35;
      const lift = Math.sin(g * Math.PI) * innerHeight * (narrow ? 0.015 : 0.16);
      const size = g < 1 || isThere ? mix(aw * pop, bw * 1.15, g) * land : 0;
      put(`pc-${name}`, mix(ax, bx, g), mix(ay, by, g) - lift, size, 360 * g + [-6, 4, -4][n]!);
    });
  }

  function drawAway(box: DOMRect) {
    if (!isSeen(box)) return;
    const n = clamp(Math.floor(through(box) * HAND.length), 0, HAND.length - 1);
    if (n === step) return;
    step = n;
    steps.forEach((one, i) => one.classList.toggle("on", i === n));
    turn(lives.hand!, HAND[n]!);
  }

  function drawBelt(box: DOMRect) {
    if (!isSeen(box)) return;
    const t = ((innerHeight - box.top) / (innerHeight + box.height)) * 42;
    belts[0]!.style.transform = `translate3d(${-t}%,0,0)`;
    belts[1]!.style.transform = `translate3d(${t - 46}%,0,0)`;
  }

  /** The last heading, and the stickers around it. */
  function drawEnd(box: DOMRect) {
    const h = innerHeight;
    if (box.top >= h) return AT_END.forEach((name) => hide(`end-${name}`));
    const last = read(end);
    rest = (now) => ring("end-", last, now, (n) => part((h - box.top) / h, 0.25 + n * 0.03, 0.7 + n * 0.03));
    rest(performance.now());
  }

  /** The stickers around the headings never rest. Everything else moves with the scroll. */
  function between(now: number) {
    if (!rest) return;
    const [dx, dy] = [pointer.x - lean.x, pointer.y - lean.y];
    const isLeaning = Math.abs(dx) + Math.abs(dy) > 0.002;
    // 60 pictures a second are enough for them, also on a screen that has 120.
    const since = now - rested;
    if (since < 12 && !isLeaning) return;
    rested = now;
    const by = 1 - Math.exp(-Math.min(since, 50) / 230);
    lean.x += dx * by;
    lean.y += dy * by;
    for (const lamp of lamps) lamp(since);
    rest(now);
  }
  startLoop(
    [
      { el: bench, draw: drawBench },
      { el: pcs, draw: drawComputers },
      { el: away, draw: drawAway },
      { el: belt, draw: drawBelt },
      // Last: the first one forgets which heading it was.
      { el: end, draw: drawEnd },
    ],
    between,
  );

  steps.forEach((one, n) =>
    $("button", one).addEventListener("click", () => scrollInto(away, (n + 0.5) / steps.length)),
  );
}
