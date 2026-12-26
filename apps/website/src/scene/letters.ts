import { startCopying } from "./copy";
import { $, $$, moves } from "./dom";
import { add, flying, hide, layerIn, put, readLayers } from "./fly";
import { isSeen, startLoop, through } from "./loop";
import { ease, middle, mix, part } from "./maths";
import { startTheme } from "./theme";

const LETTERS = 6;
const isNarrow = () => innerWidth < 900;

/** The page about a gateway of one's own. */
startTheme();
startCopying();
if (moves) {
  const [gate, senders, readers] = [$(".gate"), $$("[data-a]"), $$("[data-b]")];
  const layer = layerIn($("#own .pin"));
  for (let i = 0; i < LETTERS; i++) add(`mail${i}`, "doc", layer);

  /** Pages go from device to device: each leaves as a lock, and is a page again when it is there. */
  const draw = (box: DOMRect) => {
    readLayers();
    const p = through(box);
    const seen = isSeen(box);
    const g = gate.getBoundingClientRect();
    const [gx, gy] = middle(g);
    const wide = !isNarrow();
    type Point = [number, number];
    for (let i = 0; i < LETTERS; i++) {
      const id = `mail${i}`;
      const t = part(p, 0.04 + i * 0.11, 0.38 + i * 0.11);
      if (!seen || t <= 0 || t >= 1) {
        hide(id);
        continue;
      }
      const a = senders[i % senders.length]!.getBoundingClientRect();
      const b = readers[i % readers.length]!.getBoundingClientRect();
      const go = i % 2 ? 1 - t : t;
      const points: [Point, Point, Point, Point] = wide
        ? [
            [a.right - 34, middle(a)[1]],
            [g.left, gy],
            [g.right, gy],
            [b.left + 34, middle(b)[1]],
          ]
        : [
            [a.right - 44, middle(a)[1]],
            [gx, g.top],
            [gx, g.bottom],
            [b.right - 44, middle(b)[1]],
          ];
      const [n, q] =
        go < 0.36 ? [0, ease(go / 0.36)] : go < 0.64 ? [1, (go - 0.36) / 0.28] : [2, ease((go - 0.64) / 0.36)];
      const [from, to] = [points[n]!, points[n + 1]!];
      const locked = go < 0.5 ? part(go, 0.1, 0.24) : 1 - part(go, 0.76, 0.9);
      const flip = Math.abs(Math.cos(locked * Math.PI));
      const art = locked > 0.5 ? "#s-lock" : "#s-doc";
      const { use } = flying[id]!;
      if (use.getAttribute("href") !== art) use.setAttribute("href", art);
      // Under the gateway it is not seen.
      const size = Math.min(1, t * 10, (1 - t) * 10) * Math.max(1 - part(go, 0.33, 0.4), part(go, 0.6, 0.67));
      const [x, y] = [mix(from[0], to[0], q), mix(from[1], to[1], q)];
      put(id, x, y, (wide ? 66 : 52) * size, Math.sin(t * 9) * 8, Math.max(0.06, flip));
    }
  };

  startLoop([{ el: $("#own"), draw }]);
}
