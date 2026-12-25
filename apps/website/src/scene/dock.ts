import { $, $$ } from "./dom";
import { ease, clamp, mix } from "./maths";

/** The Dock grows under the pointer, and what is pressed hops. */
export function startDock() {
  const dock = $(".dock");
  const items = $$<HTMLAnchorElement>("a", dock);
  const grow = (item: HTMLElement, by: number) => item.style.setProperty("--s", by.toFixed(3));
  if (matchMedia("(hover:hover)").matches) {
    dock.addEventListener("pointermove", (e) => {
      for (const item of items) {
        const { left, width } = item.getBoundingClientRect();
        grow(item, 1 + 0.55 * Math.exp(-(((e.clientX - left - width / 2) / 78) ** 2)));
      }
    });
    dock.addEventListener("pointerleave", () => {
      const start = performance.now();
      const was = items.map((item) => Number(item.style.getPropertyValue("--s") || 1));
      const shrink = () => {
        const q = ease(clamp((performance.now() - start) / 180));
        items.forEach((item, i) => grow(item, mix(was[i]!, 1, q)));
        if (q < 1 && !dock.matches(":hover")) requestAnimationFrame(shrink);
      };
      shrink();
    });
  }
  for (const item of items)
    item.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || item.classList.contains("hop")) return;
      e.preventDefault();
      item.classList.add("hop");
      setTimeout(() => {
        item.classList.remove("hop");
        const href = item.getAttribute("href")!;
        if (href.startsWith("#")) scrollTo({ top: $(href).offsetTop, behavior: "smooth" });
        else location.assign(href);
      }, 1240);
    });

  /** The last button breathes once, when it comes into view. */
  const eye = new IntersectionObserver(
    (seen) => {
      for (const { isIntersecting, target } of seen) {
        if (!isIntersecting) continue;
        target.classList.add("breathe");
        eye.disconnect();
      }
    },
    { threshold: 1, rootMargin: "0px 0px -20% 0px" },
  );
  eye.observe($("#end .btn"));
}
