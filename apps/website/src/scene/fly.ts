import type { StickerName } from "../parts/Sticker";
import { $ } from "./dom";

/** The stickers that fly over the page. */
const layer = $("#fly");
/** As large as they are drawn, and then made smaller: they stay sharp. See styles.css. */
const SIZE = 128;
export const flying: Record<string, { el: HTMLElement; use: Element; isOn: boolean }> = {};
export const add = (id: string, name: StickerName) => {
  const el = document.createElement("div");
  el.innerHTML = `<svg class="st"><use href="#s-${name}"/></svg>`;
  layer.append(el);
  flying[id] = { el, use: $("use", el), isOn: false };
};
export const put = (id: string, x: number, y: number, size: number, turned = 0, flip = 1) => {
  const s = flying[id]!;
  const isOff = size < 1 || x < -size || y < -size || x > innerWidth + size || y > innerHeight + size;
  if (isOff === s.isOn) {
    s.isOn = !isOff;
    s.el.style.visibility = isOff ? "hidden" : "visible";
  }
  if (isOff) return;
  const k = size / SIZE;
  s.el.style.transform = `translate3d(${x - SIZE / 2}px,${y - SIZE / 2}px,0) rotate(${turned}deg) scale(${k * flip},${k})`;
};
export const hide = (id: string) => put(id, 0, 0, 0);
