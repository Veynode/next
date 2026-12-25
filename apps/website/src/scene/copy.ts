import { $$, root } from "./dom";

/** The buttons beside commands. */
export function startCopying() {
  for (const button of $$("[data-copy]"))
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(button.dataset.copy!);
        button.textContent = "Copied";
      } catch {
        button.textContent = root.dataset.os === "mac" ? "Press ⌘C" : "Press Ctrl+C";
        getSelection()?.selectAllChildren(button.previousElementSibling!);
      }
      setTimeout(() => (button.textContent = "Copy"), 1600);
    });
}
