import { startCopying } from "./copy";
import { $$, root } from "./dom";
import { startTheme } from "./theme";

/* The page that says how to install it: the steps for one system at a time. Without this all of them are there. */
const picks = $$("[data-system]");
const show = () => {
  for (const pick of picks)
    if (pick.dataset.system === root.dataset.os) pick.setAttribute("aria-current", "true");
    else pick.removeAttribute("aria-current");
};
const pick = (system: string) => {
  root.dataset.os = system;
  show();
};
for (const one of picks)
  one.addEventListener("click", (e) => {
    e.preventDefault();
    pick(one.dataset.system!);
    history.replaceState(null, "", one.getAttribute("href"));
  });
addEventListener("hashchange", () => {
  const system = location.hash.slice(1);
  if (picks.some(({ dataset }) => dataset.system === system)) pick(system);
});
show();
startTheme();
startCopying();
