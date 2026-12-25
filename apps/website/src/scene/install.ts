import { demo } from "../node/node";
import { $, $$, moves } from "./dom";
import { lives, turn } from "./frames";
import { clamp } from "./maths";
import { windowOf } from "./windows";

const home = $(".home");
const stack = $("#pwa .stack");

export const app = windowOf($(".opens"), $("#launch img"), $("#launch"), (isOpen) => {
  if (!isOpen) return;
  note.leave();
  stack.classList.remove("told");
  if (safari.isOpen) safari.go(false);
});
export const safari = windowOf($(".saf"), $("#browser .st"), $("#browser"));

/**
 * From the page in Safari to an app on the Home Screen, in the steps that iOS has: the page, its menu, the share sheet,
 * all of that, the form, and the Home Screen. The scroll goes through them, with a finger that shows where, and so does
 * the person by hand.
 */
export const install = (() => {
  const INSTALLED = 5;
  const SAYS: [number: number, text: string][] = [
    [1, "Open the page in Safari, and its menu"],
    [2, "Press Share"],
    [2, "Press View More"],
    [3, "Choose Add to Home Screen"],
    [4, "Press Add"],
    [5, "Now it is an app, and it can call you"],
  ];
  /** What leads to each step, and where on it the finger goes. */
  const LEADS: [button: string, x: number, y: number][] = [
    [".pill", 0.12, 0.5],
    [".menu [data-to='2']", 0.3, 0.5],
    [".less", 0.5, 0.33],
    [".list [data-to='4']", 0.3, 0.5],
    [".add", 0.5, 0.5],
  ];
  const e = $(".saf");
  const icon = $("#launch");
  const finger = $("#pwa .finger");
  let step = 0;
  let wanted = 0;
  let wasFast = false;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const later = (ms: number, then: () => void) => timers.push(setTimeout(then, ms));

  const tell = () => {
    const [number, text] = SAYS[step]!;
    $(".say i").textContent = String(number);
    $(".say span").textContent = text;
  };
  const set = (n: number) => {
    if (n === step) return;
    const was = step;
    step = n;
    tell();
    if (n < INSTALLED) {
      e.dataset.step = String(n);
      if (was !== INSTALLED) return;
      icon.className = "none";
      note.leave();
      if (!safari.isOpen) safari.go(true);
      return;
    }
    icon.className = "slot";
    safari.go(false, -1200);
    later(620, () => icon.classList.remove("slot"));
    later(700, () => {
      if (step === INSTALLED) e.dataset.step = "0";
    });
  };
  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
    icon.classList.remove("slot");
    finger.classList.remove("on", "down");
    for (const one of $$(".hit", e)) one.classList.remove("hit");
  };
  /** A finger goes to the button and presses it, and then to the next. */
  const point = (n: number) => {
    const [selector, x, y] = LEADS[n - 1]!;
    const button = $(selector, e);
    const r = button.getBoundingClientRect();
    const h = home.getBoundingClientRect();
    finger.style.left = `${r.left + r.width * x - h.left}px`;
    finger.style.top = `${r.top + r.height * y - h.top}px`;
    finger.classList.add("on");
    later(170, () => {
      finger.classList.add("down");
      button.classList.add("hit");
    });
    later(330, () => {
      clear();
      set(n);
      if (n < wanted) later(520, () => point(n + 1));
    });
  };

  for (const button of $$("[data-to]", e))
    button.addEventListener("click", () => {
      clear();
      const n = Number(button.dataset.to);
      // The same button shows more and less.
      set(n === 3 && step === 3 ? 2 : n);
    });
  $("#browser").addEventListener("click", () => {
    if ($("#icons").classList.contains("edit")) return;
    clear();
    e.dataset.step = "0";
    safari.go(true);
  });
  $(".page", e).addEventListener("click", () => {
    if (step > 0 && step < 4) set(0);
  });
  tell();
  return {
    /** `isFast`: the page is far past it, so no finger goes through the steps any more. */
    scroll(n: number, isFast: boolean) {
      if (n === wanted && isFast === wasFast) return;
      wanted = n;
      wasFast = isFast;
      clear();
      if (n > step && !isFast && (safari.isOpen || step === INSTALLED)) point(step + 1);
      else if (n !== step) set(n);
    },
    get isInstalled() {
      return step === INSTALLED;
    },
  };
})();

/**
 * A chat waits, and the phone says so: a banner out of the Dynamic Island, as in the recording of iOS. A press on it
 * leads right to the question. It stays until then, as iOS can be told to.
 */
export const note = (() => {
  type Row = [seconds: number, width: number, top: number, height: number, blur: number];
  // oxfmt-ignore
  const IN: Row[] = [
    [0, 70, -74, 75, 8], [0.034, 104, -47, 75, 8], [0.065, 138, -22, 75, 7], [0.1, 174, 3, 75, 4.5],
    [0.134, 210, 22, 78, 2.2], [0.167, 242, 36, 81, 0.7], [0.2, 274, 48, 83, 0], [0.237, 300, 56, 84, 0],
    [0.284, 334, 63, 85, 0], [0.315, 350, 65.5, 84, 0], [0.349, 364, 66.8, 83.5, 0], [0.389, 375, 66.8, 82, 0],
    [0.435, 386, 65, 81, 0], [0.487, 394, 62.5, 80, 0], [0.6, 396.5, 59, 80, 0], [0.7, 395, 57.6, 80, 0],
    [0.8, 392, 57.5, 80, 0], [1.05, 388, 58, 80, 0],
  ];
  // oxfmt-ignore
  const OUT: Row[] = [
    [0, 388, 58, 80, 0], [0.03, 356, 49, 73, 1], [0.063, 304, 30, 63, 3], [0.096, 244, 8, 50, 5],
    [0.146, 135, -34, 28, 8],
  ];
  const e = $(".ban");
  let isOn = false;
  let timer = 0;
  let from: number | null = null;
  let wasSwiped = false;
  const play = (rows: Row[], opacity: (seconds: number) => number) => {
    const k = home.getBoundingClientRect().width / 402;
    const end = rows.at(-1)![0];
    const frames = rows.map(([t, w, y, h, blur]) => ({
      offset: t / end,
      transform: `translateY(${(y - 58) * k}px) scale(${w / 388},${h / 80})`,
      filter: `blur(${blur * k}px)`,
      opacity: opacity(t),
    }));
    return e.animate(frames, { duration: end * 1000, fill: "both" });
  };
  const come = () => {
    if (isOn || app.isOpen || !install.isInstalled || !demo.waits()) return;
    isOn = true;
    stack.classList.add("told");
    e.tabIndex = 0;
    turn(lives.pwa!, "publish");
    e.style.visibility = "visible";
    play(IN, (t) => clamp(t / 0.1));
  };
  const leave = () => {
    clearTimeout(timer);
    timer = 0;
    if (!isOn) return;
    isOn = false;
    e.tabIndex = -1;
    play(OUT, (t) => 1 - clamp(t / 0.146)).addEventListener("finish", () => {
      if (!isOn) e.style.visibility = "hidden";
    });
  };
  e.addEventListener("pointerdown", (event) => {
    from = event.clientY;
    wasSwiped = false;
    e.setPointerCapture(event.pointerId);
  });
  e.addEventListener("pointerup", (event) => {
    wasSwiped = from !== null && from - event.clientY > 12;
    if (wasSwiped) leave();
    from = null;
  });
  e.addEventListener("click", () => {
    if (!wasSwiped) app.go(true);
    wasSwiped = false;
  });
  return {
    leave,
    /** Whether the page is where it comes. */
    scroll(isHere: boolean) {
      if (!isHere) leave();
      else if (timer === 0 && !isOn && !app.isOpen) timer = window.setTimeout(come, 650);
    },
  };
})();

/** Without movement the app is there from the start. */
export const openApp = () => {
  if (moves) app.go(true);
};
