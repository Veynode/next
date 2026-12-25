import { $, root } from "./dom";
import { clamp, part } from "./maths";

/** A value on its way to another, and how fast it is. */
type Spring = { x: number; v: number; to: number };
const springs = () => {
  const at = (x: number): Spring => ({ x, v: 0, to: x });
  return { cx: at(0), cy: at(0), w: at(0), h: at(0), r: at(14), back: at(0), blur: at(0), dark: at(0) };
};
type Springs = ReturnType<typeof springs>;

const home = $(".home");
/** Of a screen, in its points. */
const W = 402;
const FAST = 23.7;
/** The windows, which have one Home Screen behind them. */
const windows: { a: Springs; isFull: boolean }[] = [];
const most = (name: keyof Springs) => Math.max(...windows.map(({ a }) => a[name].x));

const run = (s: Spring, speed: number, dt: number) => {
  const d = s.x - s.to;
  const c = s.v + speed * d;
  const e = Math.exp(-speed * dt);
  s.x = s.to + (d + c * dt) * e;
  s.v = (s.v - speed * c * dt) * e;
};

/**
 * An app that opens out of its icon and goes back into it, as on an iPhone. The numbers were measured in the simulator,
 * frame by frame: see README.md.
 *
 * Springs without a bounce, each with its own speed, in points of a screen 402 wide and per second. Of a window there
 * are the middle, the width and the height; behind it the Home Screen draws back, blurs and goes dark. One can be
 * turned round at any time, and goes on from the speed it has.
 */
export function windowOf(el: HTMLElement, icon: Element, button: HTMLElement, onGo?: (isOpen: boolean) => void) {
  const art = $(".art", el);
  const swipe = $(".homebar", el);
  const [paper, dim, grid, bar] = [$(".paper"), $(".dim"), $("#icons"), $("#pwa .glass>.top")];
  const a = springs();
  const me = { a, isFull: false };
  windows.push(me);
  let isOpen = false;
  let wanted = false;
  let isRunning = false;
  let wasDrawn = false;
  let last = 0;
  let H = 870;
  /** Where a finger took it, and how many points a pixel is. */
  let held: { x: number; y: number; k: number } | null = null;
  const trail: [at: number, x: number, y: number][] = [];

  /** Where the icon is, with the screen as it is drawn now. */
  const place = () => {
    const b = home.getBoundingClientRect();
    const i = icon.getBoundingClientRect();
    const k = W / b.width;
    H = b.height * k;
    const cx = (i.left + i.width / 2 - b.left) * k;
    return { k, cx, cy: (i.top + i.height / 2 - b.top) * k, w: i.width * k };
  };
  const aim = () => {
    const i = place();
    a.cx.to = isOpen ? W / 2 : i.cx;
    a.cy.to = isOpen ? H / 2 : i.cy;
    a.w.to = isOpen ? W : i.w;
    a.h.to = isOpen ? H : i.w;
    a.r.to = isOpen ? 62 : i.w * 0.225;
    a.back.to = a.blur.to = a.dark.to = isOpen ? 1 : 0;
    return i;
  };

  const draw = () => {
    const isShown = isOpen || isRunning || held !== null;
    if (!isShown && !wasDrawn) return;
    wasDrawn = isShown;
    const { k } = place();
    const [w, h] = [a.w.x, a.h.x];
    const s = w / W;
    me.isFull = isOpen && !isRunning && !held;
    button.classList.toggle("off", isShown);
    el.style.visibility = isShown ? "visible" : "hidden";

    const blur = (most("blur") * 13) / k;
    grid.style.transform = `scale(${1 - 0.095 * most("back")})`;
    grid.style.filter = paper.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : "none";
    dim.style.opacity = String(0.46 * most("dark"));
    bar.style.opacity = String(clamp(1 - most("blur") * 1.8));
    home.style.visibility = windows.some((one) => one.isFull) ? "hidden" : "visible";
    if (!isShown) return;

    if (me.isFull) {
      el.style.transform = el.style.clipPath = "none";
      art.style.opacity = "0";
      el.style.setProperty("--in", "1");
      return;
    }
    const cut = Math.max(0, H - h / s) / k;
    el.style.transform = `translate3d(${(a.cx.x - w / 2) / k}px,${(a.cy.x - h / 2) / k}px,0) scale(${s})`;
    el.style.clipPath = `inset(0 0 ${cut}px 0 round ${Math.min(a.r.x, w / 2, h / 2) / s / k}px)`;
    art.style.bottom = `${cut}px`;
    const isIcon = isOpen ? 1 - part(w, 96, 190) : 1 - part(w, 75, 122);
    art.style.opacity = String(isIcon);
    el.style.setProperty("--in", String(1 - isIcon));
  };

  const tick = (now: number) => {
    if (!isRunning) return;
    const dt = Math.min(0.034, (now - last) / 1000);
    last = now;
    aim();
    run(a.w, FAST, dt);
    run(a.h, 21.5, dt);
    run(a.cx, isOpen ? FAST : 17, dt);
    run(a.cy, isOpen ? 21.5 : 17, dt);
    run(a.r, isOpen ? 42 : FAST, dt);
    run(a.back, 11, dt);
    run(a.blur, isOpen ? 20 : 16, dt);
    run(a.dark, FAST, dt);
    const all = Object.values(a);
    if (all.every((s) => Math.abs(s.x - s.to) < (s.to > 1 ? 0.3 : 0.003) && Math.abs(s.v) < 2)) {
      for (const s of all) [s.x, s.v] = [s.to, 0];
      isRunning = false;
    }
    draw();
    if (isRunning) requestAnimationFrame(tick);
  };
  const start = () => {
    grid.classList.remove("edit");
    if (isRunning) return;
    isRunning = true;
    last = performance.now();
    requestAnimationFrame(tick);
  };

  /** `kick`: how fast it already goes down, or up when it is less than 0. */
  const go = (to: boolean, kick = 0) => {
    if (to === isOpen && !held) return;
    onGo?.(to);
    const isStill = !isRunning && !held;
    const wasOpen = isOpen;
    isOpen = to;
    if (!root.classList.contains("moves")) return;
    if (isStill && !wasOpen) {
      const i = aim();
      a.cx.x = i.cx;
      a.cy.x = i.cy;
      a.w.x = a.h.x = i.w;
      a.r.x = i.w * 0.225;
    } else if (isStill && !to) [a.cx.x, a.cy.x, a.w.x, a.h.x, a.r.x] = [W / 2, H / 2, W, H, 62];
    a.cy.v += kick;
    start();
  };

  let press = 0;
  /** With the scroll: past the middle it is pressed, and opens. What is done by hand stays until they pass it again. */
  const scroll = (to: boolean) => {
    if (to === wanted) return;
    wanted = to;
    clearTimeout(press);
    button.classList.remove("pressed");
    if (to === isOpen) return;
    if (!to) return go(false, -1500);
    button.classList.add("pressed");
    press = window.setTimeout(() => {
      button.classList.remove("pressed");
      go(true);
    }, 110);
  };

  // Up from the bar: the window follows the finger with its lower edge, and goes home when it is let go.
  swipe.addEventListener("pointerdown", (e) => {
    if (!isOpen) return;
    isRunning = false;
    held = { x: e.clientX, y: e.clientY, k: place().k };
    trail.length = 0;
    swipe.setPointerCapture(e.pointerId);
  });
  swipe.addEventListener("pointermove", (e) => {
    if (!held) return;
    const { k } = held;
    const dy = Math.max(0, held.y - e.clientY) * k;
    const s = Math.max(0.3, 1 - (1.6 * dy) / H);
    trail.push([e.timeStamp, e.clientX * k, e.clientY * k]);
    if (trail.length > 5) trail.shift();
    a.w.x = W * s;
    a.h.x = H * s;
    a.r.x = 62 * Math.max(0.6, s);
    a.cx.x = W / 2 + (e.clientX - held.x) * k;
    a.cy.x = H - dy - (H * s) / 2;
    const far = Math.min(1, dy / 20);
    a.back.x = a.blur.x = far;
    a.dark.x = 0.67 + 0.33 * (1 - far);
    for (const one of Object.values(a)) one.v = 0;
    draw();
  });
  const letGo = (e: PointerEvent) => {
    if (!held) return;
    const up = (held.y - e.clientY) * held.k;
    const [first, end] = [trail[0], trail.at(-1)];
    let [vx, vy] = [0, 0];
    if (first && end && e.timeStamp - end[0] <= 70) {
      const t = Math.max(8, end[0] - first[0]) / 1000;
      [vx, vy] = [(end[1] - first[1]) / t, (end[2] - first[2]) / t];
    }
    if (e.type === "pointerup" && vy < 300 && (up > 60 || vy < -250)) {
      go(false);
      a.cx.v = clamp(vx, -2500, 2500);
      a.cy.v = clamp(vy, -2500, 0);
    }
    held = null;
    start();
  };
  swipe.addEventListener("pointerup", letGo);
  swipe.addEventListener("pointercancel", letGo);
  // With the keyboard.
  swipe.addEventListener("click", (e) => {
    if (e.detail === 0) go(false, -1500);
  });

  return {
    go,
    scroll,
    draw,
    get isOpen() {
      return isOpen;
    },
    /** Open from the start. */
    snap() {
      isOpen = true;
      isRunning = false;
      const open = { cx: W / 2, cy: H / 2, w: W, h: H, r: 62, back: 1, blur: 1, dark: 1 };
      for (const name of Object.keys(open) as (keyof Springs)[]) a[name] = { x: open[name], to: open[name], v: 0 };
      draw();
    },
  };
}
