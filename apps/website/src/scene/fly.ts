import type { StickerName } from "../parts/Sticker";
import { $ } from "./dom";

/**
 * The stickers that fly. They lie in the page itself, or in what is pinned in it, and so the browser scrolls them with
 * the words around them. What lies over the page and is moved after the scroll by a script always comes a picture late.
 */
type Layer = { el: HTMLElement; x: number; y: number };
const page: Layer = { el: $("#fly"), x: 0, y: 0 };
const layers = [page];
/** Those that belong to what is pinned: they lie in it. */
export const layerIn = (pin: HTMLElement): Layer => {
  const el = Object.assign(document.createElement("div"), { className: "fly" });
  el.ariaHidden = "true";
  pin.append(el);
  const layer = { el, x: 0, y: 0 };
  layers.push(layer);
  return layer;
};
/** Where the layers are now, before anything is put: its place is meant on the screen, as it was at this moment. */
export const readLayers = () => {
  for (const layer of layers) ({ x: layer.x, y: layer.y } = layer.el.getBoundingClientRect());
};
/** As large as they are drawn, and then made smaller: they stay sharp. See styles.css. */
const SIZE = 128;
export const flying: Record<string, { el: HTMLElement; use: Element; layer: Layer; isOn: boolean }> = {};
export const add = (id: string, name: StickerName, layer = page) => {
  const el = document.createElement("div");
  el.innerHTML = `<svg class="st"><use href="#s-${name}"/></svg>`;
  layer.el.append(el);
  flying[id] = { el, use: $("use", el), layer, isOn: false };
};
export const put = (id: string, x: number, y: number, size: number, turned = 0, flip = 1) => {
  const s = flying[id]!;
  // Half a screen above and below they are there already: the page may be further than the script knows.
  const far = size + innerHeight / 2;
  const isOff = size < 1 || x < -size || y < -far || x > innerWidth + size || y > innerHeight + far;
  if (isOff === s.isOn) {
    s.isOn = !isOff;
    s.el.style.visibility = isOff ? "hidden" : "visible";
  }
  if (isOff) return;
  const k = size / SIZE;
  const [left, top] = [x - s.layer.x - SIZE / 2, y - s.layer.y - SIZE / 2];
  s.el.style.transform = `translate3d(${left}px,${top}px,0) rotate(${turned}deg) scale(${k * flip},${k})`;
};
export const hide = (id: string) => put(id, 0, 0, 0);
