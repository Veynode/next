/** How the field looks with the focus, which a copy of it does not have. */
const FOCUSED = ["background-color", "border-color", "box-shadow", "outline"];

/**
 * Shows a still copy of a field in its place while the field itself is somewhere else for iOS to look at, and hides
 * that. The copy is for the eye only: no form sends it, no password manager fills it, and nothing can reach it. It
 * scrolls with what is around the field. Returns what takes it away again.
 */
export function standInFor(field: HTMLElement): (() => void) | undefined {
  const parent = field.parentElement;
  if (!parent) return undefined;
  const look = getComputedStyle(field);
  const copy = field.cloneNode(true) as HTMLElement;
  for (const name of ["id", "name", "autofocus"]) copy.removeAttribute(name);
  for (const [name, value] of [
    ["aria-hidden", "true"],
    ["autocomplete", "off"],
    ["form", ""], // of no form
    ["inert", ""],
  ] as const)
    copy.setAttribute(name, value);
  if (isInput(field) && isInput(copy)) copy.value = field.value;

  const { opacity } = field.style;
  const { position } = parent.style;
  const box = field.getBoundingClientRect();
  if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
  const around = parent.getBoundingClientRect();
  Object.assign(copy.style, {
    position: "absolute",
    boxSizing: "border-box",
    margin: "0",
    transition: "none",
    left: `${box.left - around.left - parent.clientLeft + parent.scrollLeft}px`,
    top: `${box.top - around.top - parent.clientTop + parent.scrollTop}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    maxWidth: "none",
    maxHeight: "none",
  });
  for (const name of FOCUSED) copy.style.setProperty(name, look.getPropertyValue(name));
  // Before it: what is last in there, or follows the field, stays so.
  field.before(copy);
  copy.scrollTop = field.scrollTop;
  copy.scrollLeft = field.scrollLeft;
  field.style.opacity = "0";
  return () => {
    copy.remove();
    parent.style.position = position;
    field.style.opacity = opacity;
  };
}

const isInput = (el: HTMLElement): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
