import { $, touch } from "./dom";

/** The dots, in px: see .lamp in styles.css. */
const GRID = 16;

/**
 * A light that follows the mouse over a heading, and shows the dots of the paper in it. Only two boxes are moved, the
 * light and the dots against it, so nothing is painted again. The function it gives moves it on by so many ms.
 */
export function startLamp(words: HTMLElement): (ms: number) => void {
  const lamp = $(".lamp", words);
  const dots = $("i", lamp);
  if (touch) return () => {};
  const at = { x: 0, y: 0 };
  let to: { x: number; y: number } | null = null;
  let isOn = false;
  words.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      const box = lamp.parentElement!.getBoundingClientRect();
      to = { x: e.clientX - box.left, y: e.clientY - box.top };
      if (isOn) return;
      isOn = true;
      Object.assign(at, to);
      lamp.classList.add("on");
    },
    { passive: true },
  );
  words.addEventListener("pointerleave", () => {
    isOn = false;
    lamp.classList.remove("on");
  });
  return (ms) => {
    if (!to) return;
    const by = 1 - Math.exp(-Math.min(ms, 50) / 90);
    at.x += (to.x - at.x) * by;
    at.y += (to.y - at.y) * by;
    lamp.style.transform = `translate3d(${at.x}px,${at.y}px,0)`;
    dots.style.transform = `translate3d(${-(at.x % GRID)}px,${-(at.y % GRID)}px,0)`;
    if (Math.abs(to.x - at.x) + Math.abs(to.y - at.y) < 0.2) to = null;
  };
}
